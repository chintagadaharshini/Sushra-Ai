// Spoken patient names → patients on the worker's list. STT may write a name in Telugu,
// Devanagari or Latin script, so names are compared as phonetic consonant skeletons.
// Never guesses: the caller selects only when exactly one patient matches.

const TE: Record<string, string> = {
  అ: "a", ఆ: "a", ఇ: "i", ఈ: "i", ఉ: "u", ఊ: "u", ఋ: "r", ఎ: "e", ఏ: "e", ఐ: "ai", ఒ: "o", ఓ: "o", ఔ: "au",
  క: "k", ఖ: "k", గ: "g", ఘ: "g", ఙ: "n", చ: "c", ఛ: "c", జ: "j", ఝ: "j", ఞ: "n", ట: "t", ఠ: "t", డ: "d", ఢ: "d", ణ: "n",
  త: "t", థ: "t", ద: "d", ధ: "d", న: "n", ప: "p", ఫ: "p", బ: "b", భ: "b", మ: "m", య: "y", ర: "r", ఱ: "r", ల: "l", ళ: "l",
  వ: "v", శ: "s", ష: "s", స: "s", హ: "h", "ం": "n",
};
const HI: Record<string, string> = {
  अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ऋ: "r", ए: "e", ऐ: "ai", ओ: "o", औ: "au",
  क: "k", ख: "k", ग: "g", घ: "g", ङ: "n", च: "c", छ: "c", ज: "j", झ: "j", ञ: "n", ट: "t", ठ: "t", ड: "d", ढ: "d", ण: "n",
  त: "t", थ: "t", द: "d", ध: "d", न: "n", प: "p", फ: "p", ब: "b", भ: "b", म: "m", य: "y", र: "r", ल: "l", ळ: "l",
  व: "v", श: "s", ष: "s", स: "s", ह: "h", "ं": "n", "ँ": "n",
};

const VOWEL = /^[aeiou]/;

/** Phonetic skeleton: initial-vowel marker + consonant classes, repeats collapsed. */
export function nameSkeleton(word: string): string {
  const w = word.normalize("NFD").replace(/[̀-़ͯ]/g, "").normalize("NFC").toLowerCase();
  let latin = "";
  for (const ch of w) latin += TE[ch] ?? HI[ch] ?? (/[a-z]/.test(ch) ? ch : "");
  latin = latin
    .replace(/ksh|x/g, "ks").replace(/sh|zh/g, "s").replace(/ch/g, "c").replace(/([kgjtdpb])h/g, "$1").replace(/th/g, "t")
    .replace(/w/g, "v").replace(/z/g, "j").replace(/q/g, "k").replace(/f/g, "p").replace(/m(?=[pb])/g, "n");
  const head = VOWEL.test(latin) ? "V" : latin[0] ?? "";
  const rest = (VOWEL.test(latin) ? latin : latin.slice(1)).replace(/[aeiouh]/g, "");
  return (head + rest).replace(/(.)\1+/g, "$1");
}

export interface NamedPatient {
  patientId: string;
  fullName: string;
}

/** Patients whose name matches every spoken name word (Latin substring, or same skeleton / prefix). */
export function matchPatients<T extends NamedPatient>(query: string, patients: readonly T[]): T[] {
  const q = query.normalize("NFC").toLowerCase().trim();
  if (!q) return [];
  const exact = patients.filter((p) => p.fullName.toLowerCase() === q);
  if (exact.length) return exact;
  const qWords = q.split(/\s+/).filter((w) => w.length >= 2);
  if (!qWords.length) return [];
  return patients.filter((p) => {
    const tokens = p.fullName.split(/\s+/);
    const skels = tokens.map(nameSkeleton);
    return qWords.every((w) => {
      if (/^[a-z]+$/.test(w) && tokens.some((tok) => tok.toLowerCase().startsWith(w) && w.length >= 3)) return true;
      const s = nameSkeleton(w);
      return s.length >= 2 && skels.some((k) => k === s || (s.length >= 3 && k.startsWith(s)));
    });
  });
}
