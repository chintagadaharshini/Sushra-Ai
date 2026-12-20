// Localised assistant responses (English / Hindi / Telugu).
import { type Lang } from "../domain";
import type { RecordCategory } from "./intents";

type Dict = Record<string, Record<Lang, string>>;

export const R: Dict = {
  greetingTitle: { en: "How can I help you?", hi: "मैं आपकी कैसे मदद करूँ?", te: "నేను మీకు ఎలా సహాయం చేయగలను?" },
  openingRecords: { en: "Sure. Opening your health records.", hi: "ज़रूर। आपके हेल्थ रिकॉर्ड खोल रही हूँ।", te: "తప్పకుండా. మీ హెల్త్ రికార్డ్స్ తెరుస్తున్నాను." },
  recordsShown: { en: "You have {n} records. The newest is at the top.", hi: "आपके {n} रिकॉर्ड हैं। सबसे नया सबसे ऊपर है।", te: "మీకు {n} రికార్డ్స్ ఉన్నాయి. తాజాది పైన ఉంది." },
  openingDashboard: { en: "Opening your dashboard.", hi: "आपका डैशबोर्ड खोल रही हूँ।", te: "మీ డాష్‌బోర్డ్ తెరుస్తున్నాను." },
  openingProfile: { en: "Opening your profile and preferences.", hi: "आपकी प्रोफ़ाइल और पसंद खोल रही हूँ।", te: "మీ ప్రొఫైల్ మరియు ప్రాధాన్యతలు తెరుస్తున్నాను." },
  openingReportLatest: { en: "Opening your latest {label} report, dated {date}.", hi: "आपकी सबसे नई {label} रिपोर्ट खोल रही हूँ, तारीख {date}।", te: "మీ తాజా {label} రిపోర్ట్ తెరుస్తున్నాను, తేదీ {date}." },
  openingReport: { en: "Opening your {label} record from {date}.", hi: "{date} का आपका {label} रिकॉर्ड खोल रही हूँ।", te: "{date} నాటి మీ {label} రికార్డ్ తెరుస్తున్నాను." },
  chooseRecord: { en: "I found {n} matching records. Which one would you like? Say first, second, or tap one.", hi: "मुझे {n} रिकॉर्ड मिले। आपको कौन-सा चाहिए? पहला, दूसरा बोलें या किसी एक पर टैप करें।", te: "{n} రికార్డ్స్ దొరికాయి. మీకు ఏది కావాలి? మొదటిది, రెండవది అని చెప్పండి లేదా ఒకదాన్ని నొక్కండి." },
  choiceNotUnderstood: { en: "Sorry, which one? Say first, second, or tap an option.", hi: "माफ़ कीजिए, कौन-सा? पहला, दूसरा बोलें या विकल्प पर टैप करें।", te: "క్షమించండి, ఏది? మొదటిది, రెండవది అని చెప్పండి లేదా ఒక ఎంపికను నొక్కండి." },
  noRecordMatch: { en: "I couldn't find a matching record.", hi: "मिलता-जुलता रिकॉर्ड नहीं मिला।", te: "సరిపోయే రికార్డ్ దొరకలేదు." },
  explainIntro: { en: "I'll help explain your report in simple language.", hi: "मैं आपकी रिपोर्ट आसान भाषा में समझाने में मदद करूँगी।", te: "మీ రిపోర్ట్‌ను సులభమైన భాషలో వివరించడంలో సహాయం చేస్తాను." },
  explainWhich: { en: "Which report should I explain? Choose one below.", hi: "मैं कौन-सी रिपोर्ट समझाऊँ? नीचे से एक चुनें।", te: "ఏ రిపోర్ట్‌ను వివరించాలి? కింద నుండి ఒకటి ఎంచుకోండి." },
  explainFailed: { en: "Sorry, I couldn't load that report to explain it. Nothing was shared.", hi: "माफ़ कीजिए, समझाने के लिए रिपोर्ट लोड नहीं हो सकी। कुछ भी साझा नहीं किया गया।", te: "క్షమించండి, వివరించడానికి రిపోర్ట్ లోడ్ కాలేదు. ఏదీ పంచుకోలేదు." },
  confirmField: { en: "Would you like me to set your {field} to {value}?", hi: "क्या मैं {field} को {value} कर दूँ?", te: "మీ {field}: {value} అని మార్చమంటారా?" },
  sayYesNo: { en: "Say yes or no, or use the buttons.", hi: "हाँ या नहीं बोलें, या बटन दबाएँ।", te: "అవును లేదా వద్దు అని చెప్పండి, లేదా బటన్ నొక్కండి." },
  fieldSaved: { en: "Done. Your {field} is now {value}, and it has been saved.", hi: "हो गया। {field} अब {value} है और सेव कर दिया गया है।", te: "పూర్తయింది. మీ {field} ఇప్పుడు {value}. ఇది సేవ్ అయింది." },
  fieldFilled: { en: "I've filled {field} with {value}. Please review the form and press Submit yourself.", hi: "मैंने {field} में {value} भर दिया है। कृपया फ़ॉर्म जाँचें और सबमिट ख़ुद दबाएँ।", te: "{field}లో {value} నింపాను. దయచేసి ఫారమ్ సరిచూసి సబ్మిట్ మీరే నొక్కండి." },
  updateFailed: { en: "Sorry, I couldn't save that change, so nothing was changed. Please try again.", hi: "माफ़ कीजिए, बदलाव सेव नहीं हो सका, इसलिए कुछ नहीं बदला। कृपया फिर कोशिश करें।", te: "క్షమించండి, మార్పు సేవ్ కాలేదు, కాబట్టి ఏమీ మారలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి." },
  formNotAvailable: { en: "That field isn't on this screen. Open the appointment request form first.", hi: "यह फ़ील्ड इस स्क्रीन पर नहीं है। पहले अपॉइंटमेंट अनुरोध फ़ॉर्म खोलें।", te: "ఆ ఫీల్డ్ ఈ స్క్రీన్‌లో లేదు. ముందు అపాయింట్‌మెంట్ అభ్యర్థన ఫారమ్ తెరవండి." },
  symptomsLabel: { en: "Symptoms", hi: "लक्षण", te: "లక్షణాలు" },
  confirmMeasurement: { en: "Shall I save this to your health diary as a reading you reported: {value}?", hi: "क्या मैं इसे आपकी हेल्थ डायरी में आपकी बताई रीडिंग के रूप में सेव कर दूँ: {value}?", te: "దీన్ని మీరు చెప్పిన రీడింగ్‌గా మీ హెల్త్ డైరీలో సేవ్ చేయమంటారా: {value}?" },
  confirmSymptom: { en: "Shall I note these symptoms in your health diary: {value}?", hi: "क्या मैं ये लक्षण आपकी हेल्थ डायरी में लिख दूँ: {value}?", te: "ఈ లక్షణాలను మీ హెల్త్ డైరీలో నమోదు చేయమంటారా: {value}?" },
  contextAssumed: { en: "You didn't say fasting or after food, so I'll mark it as a random reading.", hi: "आपने खाली पेट या खाने के बाद नहीं बताया, इसलिए मैं इसे रैंडम रीडिंग मानूँगी।", te: "ఖాళీ కడుపుతోనా, భోజనం తర్వాతనా చెప్పలేదు, కాబట్టి ర్యాండమ్ రీడింగ్‌గా గుర్తిస్తాను." },
  diarySaved: { en: "Saved to your health diary as patient-reported. You can see it on your health timeline.", hi: "आपकी हेल्थ डायरी में स्वयं बताई गई जानकारी के रूप में सेव हो गया। इसे आप हेल्थ टाइमलाइन पर देख सकते हैं।", te: "మీరు చెప్పిన సమాచారంగా మీ హెల్త్ డైరీలో సేవ్ అయింది. మీ హెల్త్ టైమ్‌లైన్‌లో చూడవచ్చు." },
  diarySaveFailed: { en: "Sorry, I couldn't save that. Nothing was recorded. Please try again or use the form on the timeline page.", hi: "माफ़ कीजिए, सेव नहीं हो सका। कुछ भी दर्ज नहीं हुआ। फिर से कोशिश करें या टाइमलाइन पेज का फ़ॉर्म इस्तेमाल करें।", te: "క్షమించండి, సేవ్ కాలేదు. ఏదీ నమోదు కాలేదు. మళ్ళీ ప్రయత్నించండి లేదా టైమ్‌లైన్ పేజీలోని ఫారం ఉపయోగించండి." },
  diaryNeedValue: { en: "I couldn't catch a complete {kind} reading. Please say it again, for example: my blood pressure is 130 over 85, or fasting sugar 110.", hi: "मुझे {kind} की पूरी रीडिंग समझ नहीं आई। कृपया फिर से बोलें, जैसे: मेरा बीपी 130 बटा 85 है, या खाली पेट शुगर 110।", te: "{kind} పూర్తి రీడింగ్ అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి, ఉదాహరణకు: నా బీపీ 130 బై 85, లేదా ఖాళీ కడుపు షుగర్ 110." },
  diaryImplausible: { en: "That {kind} value doesn't look right and may have been misheard, so I haven't saved it. Please say it again.", hi: "{kind} का यह मान सही नहीं लगता, शायद ठीक से सुना नहीं गया, इसलिए सेव नहीं किया। कृपया फिर से बोलें।", te: "ఈ {kind} విలువ సరిగ్గా అనిపించడం లేదు, సరిగా వినబడి ఉండకపోవచ్చు, అందుకే సేవ్ చేయలేదు. దయచేసి మళ్ళీ చెప్పండి." },
  readingWarning: { en: "This reading is outside the usual range. If you feel unwell, please contact your doctor, or call 108 in an emergency.", hi: "यह रीडिंग सामान्य सीमा से बाहर है। अगर तबीयत ठीक नहीं लग रही, तो अपने डॉक्टर से संपर्क करें, या आपात स्थिति में 108 पर कॉल करें।", te: "ఈ రీడింగ్ సాధారణ పరిధికి బయట ఉంది. మీకు బాగోలేకపోతే మీ డాక్టర్‌ను సంప్రదించండి, అత్యవసరమైతే 108కి కాల్ చేయండి." },
  emergency: { en: "This could be serious. If you have chest pain, difficulty breathing, fainting, fits, heavy bleeding or signs of a stroke, call 108 now or go to the nearest hospital. I cannot assess emergencies.", hi: "यह गंभीर हो सकता है। सीने में दर्द, सांस लेने में तकलीफ़, बेहोशी, दौरा, बहुत खून बहना या लकवे के लक्षण हों, तो अभी 108 पर कॉल करें या नज़दीकी अस्पताल जाएँ। मैं आपात स्थिति का आकलन नहीं कर सकती।", te: "ఇది తీవ్రమైనది కావచ్చు. ఛాతీ నొప్పి, ఊపిరి ఆడకపోవడం, స్పృహ తప్పడం, ఫిట్స్, ఎక్కువ రక్తస్రావం లేదా పక్షవాతం లక్షణాలు ఉంటే వెంటనే 108కి కాల్ చేయండి లేదా దగ్గరలోని ఆసుపత్రికి వెళ్ళండి. నేను అత్యవసర పరిస్థితిని అంచనా వేయలేను." },
  diaryNothingFound: { en: "I couldn't find a reading or symptom in that. You can say, for example: my weight is 62 kilos, or I have fever and cough.", hi: "मुझे इसमें कोई रीडिंग या लक्षण नहीं मिला। आप कह सकते हैं: मेरा वज़न 62 किलो है, या मुझे बुखार और खांसी है।", te: "అందులో రీడింగ్ గానీ లక్షణం గానీ కనబడలేదు. ఉదాహరణకు: నా బరువు 62 కిలోలు, లేదా నాకు జ్వరం, దగ్గు ఉంది అని చెప్పవచ్చు." },
  diaryPatientsOnly: { en: "The health diary is for patients. Record readings for a patient from their page during a visit.", hi: "हेल्थ डायरी मरीज़ों के लिए है। मरीज़ की रीडिंग उनके पेज से दर्ज करें।", te: "హెల్త్ డైరీ రోగుల కోసం. రోగి రీడింగ్‌లను వారి పేజీ నుండి నమోదు చేయండి." },
  openingTimeline: { en: "Opening your health timeline.", hi: "आपकी हेल्थ टाइमलाइन खोल रही हूँ।", te: "మీ హెల్త్ టైమ్‌లైన్ తెరుస్తున్నాను." },
  openingCarePlan: { en: "Opening your care plan: follow-ups and referrals from your doctor.", hi: "आपका केयर प्लान खोल रही हूँ: डॉक्टर के फॉलो-अप और रेफ़रल।", te: "మీ కేర్ ప్లాన్ తెరుస్తున్నాను: మీ డాక్టర్ ఇచ్చిన ఫాలో-అప్‌లు, రెఫరల్స్." },
  careTasksOnDashboard: { en: "Your follow-up tasks are on your dashboard.", hi: "आपके फॉलो-अप काम डैशबोर्ड पर हैं।", te: "మీ ఫాలో-అప్ పనులు డాష్‌బోర్డ్‌లో ఉన్నాయి." },
  openingTrends: { en: "Opening your health trends.", hi: "आपके स्वास्थ्य ट्रेंड खोल रही हूँ।", te: "మీ ఆరోగ్య ధోరణులు తెరుస్తున్నాను." },
  cancelled: { en: "Okay, cancelled. Nothing was changed.", hi: "ठीक है, रद्द कर दिया। कुछ नहीं बदला।", te: "సరే, రద్దు చేశాను. ఏమీ మార్చలేదు." },
  nothingToCancel: { en: "There's nothing to cancel right now.", hi: "अभी रद्द करने के लिए कुछ नहीं है।", te: "ఇప్పుడు రద్దు చేయడానికి ఏమీ లేదు." },
  pendingDropped: { en: "I've dropped the earlier pending change.", hi: "पिछला लंबित बदलाव हटा दिया है।", te: "ముందు అడిగిన మార్పును వదిలేశాను." },
  openingFacilitiesCity: { en: "Opening healthcare facility search for {city}.", hi: "{city} के लिए स्वास्थ्य केंद्र खोज खोल रही हूँ।", te: "{city} కోసం ఆరోగ్య కేంద్రాల శోధన తెరుస్తున్నాను." },
  openingFacilities: { en: "Opening the healthcare services directory.", hi: "स्वास्थ्य सेवाओं की सूची खोल रही हूँ।", te: "ఆరోగ్య సేవల జాబితా తెరుస్తున్నాను." },
  facilitiesFound: { en: "I found {n} facilities{where}.", hi: "{where} {n} स्वास्थ्य केंद्र मिले।", te: "{where} {n} ఆరోగ్య కేంద్రాలు దొరికాయి." },
  facilitiesNone: { en: "I couldn't find facilities{where}. Try another city such as Hyderabad or Visakhapatnam.", hi: "{where} कोई केंद्र नहीं मिला। हैदराबाद या विशाखापत्तनम जैसा दूसरा शहर आज़माएँ।", te: "{where} కేంద్రాలు దొరకలేదు. హైదరాబాద్ లేదా విశాఖపట్నం వంటి మరో నగరం ప్రయత్నించండి." },
  openingAppointments: { en: "Opening your appointments.", hi: "आपके अपॉइंटमेंट खोल रही हूँ।", te: "మీ అపాయింట్‌మెంట్స్ తెరుస్తున్నాను." },
  appointmentsShown: { en: "You have {n} upcoming appointments.", hi: "आपके {n} आने वाले अपॉइंटमेंट हैं।", te: "మీకు {n} రాబోయే అపాయింట్‌మెంట్స్ ఉన్నాయి." },
  openingBooking: { en: "Opening the appointment request form. Please check the details and press Submit yourself.", hi: "अपॉइंटमेंट अनुरोध फ़ॉर्म खोल रही हूँ। कृपया विवरण जाँचें और सबमिट ख़ुद दबाएँ।", te: "అపాయింట్‌మెంట్ అభ్యర్థన ఫారమ్ తెరుస్తున్నాను. వివరాలు సరిచూసి సబ్మిట్ మీరే నొక్కండి." },
  bookingFilled: { en: "I opened the form and filled in: {value}. {next}", hi: "मैंने फ़ॉर्म खोलकर भरा: {value}। {next}", te: "ఫారమ్ తెరిచి నింపాను: {value}. {next}" },
  bookingNeedFacility: { en: "Now say the facility name, for example “facility City Hospital”, or choose it on screen. Then press Submit yourself.", hi: "अब अस्पताल का नाम बोलें, जैसे “अस्पताल सिटी हॉस्पिटल”, या स्क्रीन पर चुनें। फिर सबमिट ख़ुद दबाएँ।", te: "ఇప్పుడు ఆసుపత్రి పేరు చెప్పండి, ఉదా. “ఆసుపత్రి సిటీ హాస్పిటల్”, లేదా స్క్రీన్‌పై ఎంచుకోండి. తర్వాత సబ్మిట్ మీరే నొక్కండి." },
  bookingReview: { en: "Please check the details and press Submit yourself.", hi: "कृपया विवरण जाँचें और सबमिट ख़ुद दबाएँ।", te: "వివరాలు సరిచూసి సబ్మిట్ మీరే నొక్కండి." },
  facilityNotFound: { en: "I couldn't match that facility. Say its name again, or choose it from the list on screen.", hi: "मुझे वह अस्पताल नहीं मिला। नाम फिर बोलें, या स्क्रीन की सूची से चुनें।", te: "ఆ ఆసుపత్రి దొరకలేదు. పేరు మళ్ళీ చెప్పండి, లేదా స్క్రీన్‌లోని జాబితా నుండి ఎంచుకోండి." },
  notesRejected: { en: "I can't put personal ID numbers in notes. Please type a short note yourself.", hi: "नोट में पहचान संख्या नहीं डाल सकती। कृपया छोटा नोट ख़ुद लिखें।", te: "నోట్స్‌లో గుర్తింపు నంబర్లు పెట్టలేను. దయచేసి చిన్న నోట్ మీరే రాయండి." },
  bookingMissing: { en: "Still needed: {value}. Say it, or choose it on screen.", hi: "अभी चाहिए: {value}। बोलें, या स्क्रीन पर चुनें।", te: "ఇంకా కావలసినవి: {value}. చెప్పండి, లేదా స్క్రీన్‌పై ఎంచుకోండి." },
  bookingConfirmSubmit: { en: "The request is ready: {value}. Shall I submit it? Say yes or no.", hi: "अनुरोध तैयार है: {value}। क्या मैं इसे भेज दूँ? हाँ या नहीं बोलें।", te: "అభ్యర్థన సిద్ధంగా ఉంది: {value}. పంపమంటారా? అవును లేదా వద్దు అని చెప్పండి." },
  bookingSubmitted: { en: "Done. Your appointment request has been sent. It shows as not yet confirmed until the facility confirms a time.", hi: "हो गया। आपका अपॉइंटमेंट अनुरोध भेज दिया गया है। केंद्र के समय तय करने तक यह “पुष्टि नहीं” दिखेगा।", te: "పూర్తయింది. మీ అపాయింట్‌మెంట్ అభ్యర్థన పంపబడింది. సౌకర్యం సమయం నిర్ధారించే వరకు ఇది “ఇంకా నిర్ధారణ కాలేదు” అని కనిపిస్తుంది." },
  bookingSubmitFailed: { en: "Sorry, the request was not sent. {value}", hi: "माफ़ कीजिए, अनुरोध नहीं भेजा जा सका। {value}", te: "క్షమించండి, అభ్యర్థన పంపబడలేదు. {value}" },
  scrolled: { en: "Scrolled {dir}.", hi: "{dir} स्क्रॉल किया।", te: "{dir} స్క్రోల్ చేశాను." },
  scrollLimit: { en: "You're already at the {edge} of the page.", hi: "आप पहले से पेज के {edge} पर हैं।", te: "మీరు ఇప్పటికే పేజీ {edge} ఉన్నారు." },
  goingBack: { en: "Going back.", hi: "पीछे जा रही हूँ।", te: "వెనక్కి వెళ్తున్నాను." },
  languageChanged: { en: "Okay, I'll speak English now.", hi: "ठीक है, अब मैं हिंदी में बात करूँगी।", te: "సరే, ఇకపై తెలుగులో మాట్లాడుతాను." },
  blockedSensitive: {
    en: "For your safety, I can't enter, read or store passwords, OTPs, Aadhaar numbers or ABHA credentials. Please type those yourself, only on official screens you trust.",
    hi: "आपकी सुरक्षा के लिए मैं पासवर्ड, OTP, आधार नंबर या ABHA विवरण न भरती हूँ, न पढ़ती हूँ, न सेव करती हूँ। इन्हें केवल भरोसेमंद आधिकारिक स्क्रीन पर ख़ुद टाइप करें।",
    te: "మీ భద్రత కోసం పాస్‌వర్డ్‌లు, OTPలు, ఆధార్ నంబర్లు లేదా ABHA వివరాలను నేను నమోదు చేయను, చదవను, సేవ్ చేయను. వాటిని నమ్మకమైన అధికారిక స్క్రీన్‌లలో మాత్రమే మీరే టైప్ చేయండి.",
  },
  unknown: {
    en: "Sorry, I didn't understand that. You can say “show my health records”, “find hospitals in Hyderabad” or “what can I do on this page?”.",
    hi: "माफ़ कीजिए, मैं समझ नहीं पाई। आप कह सकते हैं “मेरे हेल्थ रिकॉर्ड दिखाओ”, “हैदराबाद में अस्पताल खोजो” या “मदद”।",
    te: "క్షమించండి, అర్థం కాలేదు. మీరు “నా హెల్త్ రికార్డ్స్ చూపించు”, “హైదరాబాద్‌లో ఆసుపత్రులు వెతుకు” లేదా “సహాయం” అని చెప్పవచ్చు.",
  },
  navFailed: { en: "I tried to open that page, but it didn't load. Please try again.", hi: "मैंने वह पेज खोलने की कोशिश की, पर वह लोड नहीं हुआ। कृपया फिर कोशिश करें।", te: "ఆ పేజీ తెరవడానికి ప్రయత్నించాను, కానీ అది లోడ్ కాలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి." },
  networkError: { en: "I couldn't reach the server. Please check your connection.", hi: "सर्वर से संपर्क नहीं हो सका। कृपया अपना कनेक्शन जाँचें।", te: "సర్వర్‌ను చేరుకోలేకపోయాను. దయచేసి మీ కనెక్షన్ చూడండి." },
  sessionExpired: { en: "Your session has ended. Please sign in again.", hi: "आपका सत्र समाप्त हो गया है। कृपया फिर से साइन इन करें।", te: "మీ సెషన్ ముగిసింది. దయచేసి మళ్ళీ సైన్ ఇన్ చేయండి." },
  openingPatients: { en: "Opening your patients.", hi: "आपके मरीज़ खोल रही हूँ।", te: "మీ రోగుల జాబితా తెరుస్తున్నాను." },
  openingPatient: { en: "Opening {name}.", hi: "{name} को खोल रही हूँ।", te: "{name} వివరాలు తెరుస్తున్నాను." },
  openingRegisterPatient: { en: "Opening patient registration. Fill in the details and press Register yourself.", hi: "मरीज़ पंजीकरण खोल रही हूँ। विवरण भरें और रजिस्टर ख़ुद दबाएँ।", te: "రోగి నమోదు ఫారమ్ తెరుస్తున్నాను. వివరాలు నింపి రిజిస్టర్ మీరే నొక్కండి." },
  onlyAshaRegisters: { en: "Only ASHA workers can register patients. I've opened your patient list.", hi: "मरीज़ों का पंजीकरण केवल आशा कार्यकर्ता कर सकती हैं। मैंने आपकी मरीज़ सूची खोल दी है।", te: "రోగులను నమోదు చేయడం ఆశా కార్యకర్తలు మాత్రమే చేయగలరు. మీ రోగుల జాబితా తెరిచాను." },
  notForPatients: { en: "That's for doctors and ASHA workers. You can say “show my health records”.", hi: "यह डॉक्टरों और आशा कार्यकर्ताओं के लिए है। आप कह सकते हैं “मेरी मेडिकल रिपोर्ट दिखाओ”।", te: "ఇది డాక్టర్లు, ఆశా కార్యకర్తల కోసం. మీరు “నా హెల్త్ రికార్డ్స్ చూపించు” అని చెప్పవచ్చు." },
  careNotAvailable: { en: "That's in the patient's own app. You can say “open my patients”.", hi: "यह मरीज़ के अपने ऐप में है। आप कह सकते हैं “मेरे मरीज़ दिखाओ”।", te: "అది రోగి యాప్‌లో ఉంటుంది. మీరు “నా రోగులను చూపించు” అని చెప్పవచ్చు." },
  careOpenRecordFirst: { en: "Open a patient's record first, then say “explain it”.", hi: "पहले मरीज़ का कोई रिकॉर्ड खोलें, फिर कहें “इसे समझाओ”।", te: "ముందు రోగి రికార్డ్ తెరవండి, తర్వాత “దీన్ని వివరించు” అని చెప్పండి." },
  // Patient selection (care team)
  patientSelected: { en: "Selected {name}, patient number {n}. Opening their page.", hi: "{name} को चुना, मरीज़ नंबर {n}। उनका पेज खोल रही हूँ।", te: "{name} ఎంపికయ్యారు, రోగి నంబర్ {n}. వారి పేజీ తెరుస్తున్నాను." },
  patientNumberNotFound: { en: "There is no patient number {n} on your list. You have {total} patients.", hi: "आपकी सूची में मरीज़ नंबर {n} नहीं है। आपके {total} मरीज़ हैं।", te: "మీ జాబితాలో రోగి నంబర్ {n} లేరు. మీకు {total} మంది రోగులు ఉన్నారు." },
  patientNotFound: { en: "I couldn't find a patient called {name} on your list. Say their list number instead, for example: select patient 12.", hi: "आपकी सूची में {name} नाम का कोई मरीज़ नहीं मिला। उनका नंबर बोलें, जैसे: मरीज़ नंबर 12 चुनो।", te: "మీ జాబితాలో {name} అనే రోగి దొరకలేదు. వారి నంబర్ చెప్పండి, ఉదాహరణకు: రోగి నంబర్ 12 ఎంచుకో." },
  choosePatient: { en: "{n} patients match that name. Which one? Say the number or tap one.", hi: "इस नाम के {n} मरीज़ हैं। कौन-से? नंबर बोलें या एक पर टैप करें।", te: "ఈ పేరుతో {n} మంది రోగులు ఉన్నారు. ఎవరు? నంబర్ చెప్పండి లేదా ఒకరిని నొక్కండి." },
  tooManyPatients: { en: "Many patients match that name. Please say their list number, for example: select patient 12.", hi: "इस नाम के कई मरीज़ हैं। कृपया उनका सूची नंबर बोलें, जैसे: मरीज़ नंबर 12 चुनो।", te: "ఈ పేరుతో చాలా మంది ఉన్నారు. దయచేసి జాబితా నంబర్ చెప్పండి, ఉదాహరణకు: రోగి నంబర్ 12 ఎంచుకో." },
  // Home visits (ASHA)
  visitAshaOnly: { en: "Recording home visits by voice is for ASHA workers. Doctors add notes on the patient's page.", hi: "आवाज़ से घर की विज़िट दर्ज करना आशा कार्यकर्ताओं के लिए है। डॉक्टर मरीज़ के पेज पर नोट जोड़ें।", te: "వాయిస్‌తో ఇంటి సందర్శన నమోదు ఆశా కార్యకర్తల కోసం. డాక్టర్లు రోగి పేజీలో నోట్స్ జోడించండి." },
  visitNeedPatient: { en: "Which patient is this visit for? Say, for example: select patient 12, or open their page first. Nothing was recorded.", hi: "यह विज़िट किस मरीज़ की है? बोलें, जैसे: मरीज़ नंबर 12 चुनो, या पहले उनका पेज खोलें। कुछ दर्ज नहीं हुआ।", te: "ఈ సందర్శన ఏ రోగిది? ఉదాహరణకు: రోగి నంబర్ 12 ఎంచుకో అని చెప్పండి, లేదా ముందు వారి పేజీ తెరవండి. ఏదీ నమోదు కాలేదు." },
  visitWhatValues: { en: "Visit for {name}. What should I record? For example: BP 130 over 85, weight 60 kg, sugar 140, notes and what was advised.", hi: "{name} की विज़िट। क्या दर्ज करूँ? जैसे: बीपी 130 बटा 85, वज़न 60 किलो, शुगर 140, और नोट।", te: "{name} సందర్శన. ఏమి నమోదు చేయాలి? ఉదాహరణకు: బీపీ 130 బై 85, బరువు 60 కిలోలు, షుగర్ 140, నోట్స్." },
  visitNeedValue: { en: "I didn't catch the {kind} value. Please say it again, for example: {example}. I've kept the rest of the visit.", hi: "{kind} का मान समझ नहीं आया। कृपया फिर से बोलें, जैसे: {example}। बाकी विज़िट रखी हुई है।", te: "{kind} విలువ అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి, ఉదాహరణకు: {example}. మిగతా సందర్శన వివరాలు ఉంచాను." },
  visitUnit: { en: "Please give the {kind} in {unit}. I haven't recorded it.", hi: "कृपया {kind} {unit} में बताएँ। इसे दर्ज नहीं किया।", te: "దయచేసి {kind}ను {unit}లో చెప్పండి. దీన్ని నమోదు చేయలేదు." },
  visitInvalid: { en: "One of those values doesn't look right, so nothing was recorded. Please say the readings again.", hi: "इनमें से एक मान सही नहीं लगता, इसलिए कुछ दर्ज नहीं हुआ। कृपया रीडिंग फिर से बोलें।", te: "వాటిలో ఒక విలువ సరిగ్గా అనిపించడం లేదు, కాబట్టి ఏదీ నమోదు కాలేదు. దయచేసి రీడింగ్‌లు మళ్ళీ చెప్పండి." },
  visitFor: { en: "Home visit · {name}", hi: "घर की विज़िट · {name}", te: "ఇంటి సందర్శన · {name}" },
  confirmVisit: { en: "Shall I save this home visit for {name}: {values}?", hi: "क्या मैं {name} की यह घर की विज़िट सेव कर दूँ: {values}?", te: "{name} కోసం ఈ ఇంటి సందర్శనను సేవ్ చేయమంటారా: {values}?" },
  visitSaved: { en: "Saved. The home visit is now in {name}'s records as recorded by ASHA worker.", hi: "सेव हो गया। यह घर की विज़िट अब {name} के रिकॉर्ड में आशा कार्यकर्ता द्वारा दर्ज के रूप में है।", te: "సేవ్ అయింది. ఈ ఇంటి సందర్శన ఇప్పుడు {name} రికార్డుల్లో ఆశా కార్యకర్త నమోదుగా ఉంది." },
  visitSaveFailed: { en: "Sorry, the visit could not be saved, so nothing was recorded. Please try again or use the form on the page.", hi: "माफ़ कीजिए, विज़िट सेव नहीं हो सकी, इसलिए कुछ दर्ज नहीं हुआ। फिर से कोशिश करें या पेज का फ़ॉर्म इस्तेमाल करें।", te: "క్షమించండి, సందర్శన సేవ్ కాలేదు, కాబట్టి ఏదీ నమోదు కాలేదు. మళ్ళీ ప్రయత్నించండి లేదా పేజీలోని ఫారం వాడండి." },
  visitPatientChanged: { en: "The selected patient changed, so I did not save that visit. Nothing was recorded.", hi: "चुना गया मरीज़ बदल गया, इसलिए वह विज़िट सेव नहीं की। कुछ दर्ज नहीं हुआ।", te: "ఎంపిక చేసిన రోగి మారారు, కాబట్టి ఆ సందర్శనను సేవ్ చేయలేదు. ఏదీ నమోదు కాలేదు." },
  // Reminders
  reminderNeedTime: { en: "At what time should I remind you? For example: tomorrow at 10 am.", hi: "आपको किस समय याद दिलाऊँ? जैसे: कल सुबह 10 बजे।", te: "ఏ సమయానికి గుర్తు చేయాలి? ఉదాహరణకు: రేపు ఉదయం 10 గంటలకు." },
  reminderInPast: { en: "That time has already passed. Please say a later time.", hi: "वह समय निकल चुका है। कृपया बाद का समय बताएँ।", te: "ఆ సమయం ఇప్పటికే గడిచిపోయింది. దయచేసి తర్వాతి సమయం చెప్పండి." },
  reminderLabel: { en: "Reminder", hi: "रिमाइंडर", te: "రిమైండర్" },
  reminderDefaultTitle: { en: "Reminder", hi: "रिमाइंडर", te: "రిమైండర్" },
  whenLabel: { en: "When", hi: "कब", te: "ఎప్పుడు" },
  titleLabel: { en: "About", hi: "किस बारे में", te: "దేని గురించి" },
  patientLabel: { en: "Patient", hi: "मरीज़", te: "రోగి" },
  confirmReminder: { en: "Shall I set a reminder “{title}” for {when}{patient}?", hi: "क्या मैं {when} के लिए “{title}” का रिमाइंडर लगा दूँ{patient}?", te: "{when}కి “{title}” రిమైండర్ పెట్టమంటారా{patient}?" },
  reminderFor: { en: " for {name}", hi: " ({name} के लिए)", te: " ({name} కోసం)" },
  reminderSaved: { en: "Reminder saved for {when}. You'll see it on your dashboard; no message is sent.", hi: "{when} के लिए रिमाइंडर सेव हो गया। यह आपके डैशबोर्ड पर दिखेगा; कोई संदेश नहीं भेजा जाता।", te: "{when}కి రిమైండర్ సేవ్ అయింది. ఇది మీ డాష్‌బోర్డ్‌లో కనిపిస్తుంది; ఏ సందేశం పంపబడదు." },
  reminderSaveFailed: { en: "Sorry, the reminder could not be saved. Nothing was changed.", hi: "माफ़ कीजिए, रिमाइंडर सेव नहीं हो सका। कुछ नहीं बदला।", te: "క్షమించండి, రిమైండర్ సేవ్ కాలేదు. ఏమీ మారలేదు." },
  openingHelp: { en: "Opening the voice command guide.", hi: "वॉइस कमांड गाइड खोल रही हूँ।", te: "వాయిస్ కమాండ్ గైడ్ తెరుస్తున్నాను." },
};

export const DIR_WORDS: Record<string, Record<Lang, string>> = {
  down: { en: "down", hi: "नीचे", te: "కిందకి" },
  up: { en: "up", hi: "ऊपर", te: "పైకి" },
  top: { en: "to the top", hi: "सबसे ऊपर", te: "పైభాగానికి" },
  bottom: { en: "to the bottom", hi: "सबसे नीचे", te: "చివరికి" },
};
export const EDGE_WORDS: Record<"top" | "bottom", Record<Lang, string>> = {
  top: { en: "top", hi: "सबसे ऊपर", te: "పైభాగంలో" },
  bottom: { en: "bottom", hi: "सबसे नीचे", te: "చివరలో" },
};

export const FIELD_LABELS: Record<string, Record<Lang, string>> = {
  city: { en: "city", hi: "शहर", te: "నగరం" },
  preferredLanguage: { en: "preferred language", hi: "पसंदीदा भाषा", te: "ఇష్టమైన భాష" },
  textScale: { en: "text size", hi: "अक्षरों का आकार", te: "అక్షరాల పరిమాణం" },
  voiceResponses: { en: "voice responses", hi: "आवाज़ में जवाब", te: "వాయిస్ సమాధానాలు" },
  department: { en: "department", hi: "विभाग", te: "విభాగం" },
  preferredDate: { en: "preferred date", hi: "पसंदीदा तारीख", te: "ఇష్టమైన తేదీ" },
  facility: { en: "facility", hi: "अस्पताल / केंद्र", te: "ఆసుపత్రి / కేంద్రం" },
  notes: { en: "notes", hi: "नोट", te: "నోట్స్" },
};

export const VALUE_LABELS: Record<string, Record<Lang, string>> = {
  en: { en: "English", hi: "अंग्रेज़ी", te: "ఇంగ్లీష్" },
  hi: { en: "Hindi", hi: "हिंदी", te: "హిందీ" },
  te: { en: "Telugu", hi: "तेलुगु", te: "తెలుగు" },
  normal: { en: "normal", hi: "सामान्य", te: "సాధారణ" },
  large: { en: "large", hi: "बड़ा", te: "పెద్ద" },
  xlarge: { en: "extra large", hi: "बहुत बड़ा", te: "చాలా పెద్ద" },
  true: { en: "on", hi: "चालू", te: "ఆన్" },
  false: { en: "off", hi: "बंद", te: "ఆఫ్" },
};

export const CATEGORY_LABELS: Record<RecordCategory, Record<Lang, string>> = {
  blood_test: { en: "blood test", hi: "ब्लड टेस्ट", te: "బ్లడ్ టెస్ట్" },
  diabetes: { en: "blood sugar", hi: "ब्लड शुगर", te: "బ్లడ్ షుగర్" },
  lipid: { en: "cholesterol", hi: "कोलेस्ट्रॉल", te: "కొలెస్ట్రాల్" },
  thyroid: { en: "thyroid", hi: "थायरॉइड", te: "థైరాయిడ్" },
  consultation: { en: "consultation summary", hi: "परामर्श सारांश", te: "కన్సల్టేషన్ సారాంశం" },
  prescription: { en: "prescription", hi: "प्रिस्क्रिप्शन", te: "ప్రిస్క్రిప్షన్" },
  chest_xray: { en: "chest X-ray", hi: "छाती का एक्स-रे", te: "ఛాతీ ఎక్స్-రే" },
  bp_log: { en: "blood pressure log", hi: "ब्लड प्रेशर लॉग", te: "బీపీ లాగ్" },
};

export function t(lang: Lang, key: keyof typeof R | string, vars: Record<string, string | number> = {}): string {
  const entry = R[key];
  const template = entry ? entry[lang] ?? entry.en : key;
  return template.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : "")).replace(/\s+([।.,])/g, "$1").trim();
}

/** Page-aware help for "what can I do on this page?" */
export function pageHelp(path: string, lang: Lang): string {
  const page = path.startsWith("/records/") ? "detail" : path.split("/")[1] || "dashboard";
  const H: Record<string, Record<Lang, string>> = {
    dashboard: {
      en: "This is your dashboard. You can say: show my health records, show my appointments, find hospitals in Hyderabad, or open my profile.",
      hi: "यह आपका डैशबोर्ड है। आप कह सकते हैं: मेरे हेल्थ रिकॉर्ड दिखाओ, मेरे अपॉइंटमेंट दिखाओ, हैदराबाद में अस्पताल खोजो, या मेरी प्रोफ़ाइल खोलो।",
      te: "ఇది మీ డాష్‌బోర్డ్. మీరు ఇలా చెప్పవచ్చు: నా హెల్త్ రికార్డ్స్ చూపించు, నా అపాయింట్‌మెంట్స్ చూపించు, హైదరాబాద్‌లో ఆసుపత్రులు వెతుకు, లేదా నా ప్రొఫైల్ తెరువు.",
    },
    records: {
      en: "This page lists your records, newest first. Say: open the latest one, open the second one, or open my blood test report.",
      hi: "इस पेज पर आपके रिकॉर्ड हैं, सबसे नया पहले। बोलें: सबसे नया वाला खोलो, दूसरा वाला खोलो, या मेरी ब्लड टेस्ट रिपोर्ट खोलो।",
      te: "ఈ పేజీలో మీ రికార్డ్స్ ఉన్నాయి, తాజావి ముందు. ఇలా చెప్పండి: లేటెస్ట్ ది తెరువు, రెండవది తెరువు, లేదా నా బ్లడ్ టెస్ట్ రిపోర్ట్ తెరువు.",
    },
    detail: {
      en: "This is a single record. Say: explain it, explain it in Telugu, or go back.",
      hi: "यह एक रिकॉर्ड है। बोलें: इसे समझाओ, इसे तेलुगु में समझाओ, या पीछे जाओ।",
      te: "ఇది ఒక రికార్డ్. ఇలా చెప్పండి: దీన్ని వివరించు, హిందీలో వివరించు, లేదా వెనక్కి వెళ్ళు.",
    },
    facilities: {
      en: "Search healthcare facilities. Say: find hospitals in Visakhapatnam, show clinics in Hyderabad, or find pharmacies.",
      hi: "स्वास्थ्य केंद्र खोजें। बोलें: विशाखापत्तनम में अस्पताल खोजो, हैदराबाद में क्लिनिक दिखाओ।",
      te: "ఆరోగ్య కేంద్రాలు వెతకండి. ఇలా చెప్పండి: విశాఖపట్నంలో ఆసుపత్రులు వెతుకు, హైదరాబాద్‌లో క్లినిక్‌లు చూపించు.",
    },
    appointments: {
      en: "See your appointments. Say: open appointment booking. In the form, say: set department to cardiology, or set date to tomorrow. You press Submit yourself.",
      hi: "अपने अपॉइंटमेंट देखें। बोलें: अपॉइंटमेंट बुकिंग खोलो। फ़ॉर्म में बोलें: विभाग हृदय करो, या तारीख कल करो। सबमिट आप ख़ुद दबाएँगे।",
      te: "మీ అపాయింట్‌మెంట్స్ చూడండి. ఇలా చెప్పండి: అపాయింట్‌మెంట్ బుకింగ్ తెరువు. ఫారమ్‌లో: విభాగం కార్డియాలజీ పెట్టు, తేదీ రేపు పెట్టు. సబ్మిట్ మీరే నొక్కాలి.",
    },
    profile: {
      en: "Change your preferences by voice. Say: set my city to Visakhapatnam, set my preferred language to Telugu, or make the text large. I will ask before saving.",
      hi: "आवाज़ से अपनी पसंद बदलें। बोलें: मेरा शहर हैदराबाद करो, मेरी पसंदीदा भाषा हिंदी करो, या अक्षर बड़े करो। सेव करने से पहले मैं पूछूँगी।",
      te: "వాయిస్‌తో మీ ప్రాధాన్యతలు మార్చండి. ఇలా చెప్పండి: నా నగరం విశాఖపట్నం కి మార్చు, నా ఇష్టమైన భాష తెలుగు కి మార్చు, లేదా అక్షరాలు పెద్దవి చేయి. సేవ్ చేసే ముందు నేను అడుగుతాను.",
    },
  };
  return (H[page] ?? H.dashboard)[lang];
}
