// Matches spoken facility names (Telugu / Hindi script, as the speech recogniser writes them)
// to English facility names, by comparing consonant "skeletons". Used only to pick an option
// from the real facility list; nothing is ever invented.
const IND: Record<string, string> = {};
const put = (chars: string, k: string) => { for (const c of chars) IND[c] = k; };
// Telugu
put("కఖగఘ", "K"); put("చఛజఝ", "C"); put("టఠడఢతథదధ", "T"); put("ణనఙఞమంం", "N"); put("పఫబభ", "P");
put("ర", "R"); put("ల ళ", "L"); put("వ", "V"); put("శషస", "S");
// Devanagari
put("कखगघक़ख़ग़", "K"); put("चछजझज़", "C"); put("टठडढतथदधड़ढ़", "T"); put("णनङञमं", "N"); put("पफबभफ़", "P");
put("र", "R"); put("ल", "L"); put("व", "V"); put("शषसश़", "S");

const LAT: Record<string, string> = { p: "P", b: "P", f: "P", t: "T", d: "T", k: "K", g: "K", c: "K", q: "K", j: "C", s: "S", z: "S", v: "V", w: "V", m: "N", n: "N", r: "R", l: "L", x: "KS" };

export function skeleton(word: string): string {
  const w = word.normalize("NFC").toLowerCase();
  let out = "";
  if (/[\u0900-\u0DFF]/.test(w)) {
    for (const ch of w) out += IND[ch] ?? "";
  } else {
    const l = w.replace(/ch/g, "C").replace(/sh/g, "S").replace(/[^a-zC S]/g, "");
    for (const ch of l) out += ch === "C" || ch === "S" ? ch : (LAT[ch] ?? "");
  }
  return out.replace(/(.)\1+/g, "$1");
}

const GENERIC = new Set(["HSPTL", "KLNK", "SNTR", "HLT", "PHC", "TSTRKT", "NTKL", "KVRNNT", "KVRNT", "T", "P", "N", "PRN", "KMNT", "SB", "NTL", "SNTRL"]);
// skeletons of words too common to identify a facility on their own (hospital, clinic, centre, health, district, medical, government…)
const GENERIC_WORDS = ["hospital", "clinic", "centre", "center", "health", "district", "medical", "government", "community", "primary", "sub", "general", "the", "of", "and", "govt"].map(skeleton);
const isGeneric = (s: string) => GENERIC_WORDS.includes(s) || GENERIC.has(s) || s.length < 2;

const similar = (a: string, b: string) => {
  if (!a || !b) return false;
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (s.length >= 3 && l.startsWith(s)) return true; // "విశాఖ" ~ "Visakhapatnam"
  if (s.length >= 4 && l.length === s.length + 1) { // one dropped letter
    for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  }
  return false;
};

export interface FacilityLike { id: string; name: string; city?: string }

export function matchFacility<T extends FacilityLike>(spoken: string, facilities: T[]): T | undefined {
  const heard = spoken.normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).map(skeleton).filter(Boolean);
  if (heard.length === 0) return undefined;
  let best: { f: T; score: number; hits: number } | undefined;
  for (const f of facilities) {
    const words = `${f.name} ${f.city ?? ""}`.split(/[^\p{L}\p{N}]+/u).map(skeleton).filter(Boolean);
    const key = words.filter((w) => !isGeneric(w));
    if (key.length === 0) continue;
    const hits = key.filter((k) => heard.some((h) => similar(h, k))).length;
    if (hits === 0) continue;
    const score = hits / key.length;
    if (!best || score > best.score || (score === best.score && hits > best.hits)) best = { f, score, hits };
  }
  return best && best.score >= 0.5 ? best.f : undefined;
}
