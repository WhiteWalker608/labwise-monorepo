import type { Answer, Intent, Language, Report } from './contracts.js';
import audioManifest from './demoAudioManifest.json' with { type: 'json' };

// Exact text AND locale only: changed readings must never play the sample's values.
const audioByText = new Map(audioManifest.map((clip) => [`${clip.language}\n${clip.spokenText}`, clip.audioUrl]));
function withDemoAudio(answer: Answer): Answer {
  const audioUrl = audioByText.get(`${answer.language}\n${answer.spokenText}`);
  return audioUrl ? { ...answer, audioUrl } : answer;
}

// These badges are the supplied prototype fixture, not clinical severity rules.
export const sampleReport: Report = {
  id: 'rajesh-sharma-demo',
  patient: { name: 'Rajesh Sharma', age: 58, sex: 'male' },
  labName: 'Thyrocare',
  reportDate: '18 Nov',
  title: 'Comprehensive Sugar, Thyroid & Lipid Panel',
  biomarkers: [
    { id: 'hba1c', name: 'HbA1c', plainName: '3-Month Sugar', value: 7.4, unit: '%', refRange: '< 5.7', status: 'red', plainMeaning: 'Average blood sugar over about three months; above the sample reference range.' },
    { id: 'tsh', name: 'TSH', plainName: 'Thyroid Signal', value: 6.8, unit: 'µIU/mL', refRange: '0.4–4.2', status: 'red', plainMeaning: 'A hormone that signals the thyroid; above the sample reference range.' },
    { id: 'fasting-glucose', name: 'Fasting Glucose', plainName: 'Fasting Sugar', value: 138, unit: 'mg/dL', refRange: '70–100', status: 'amber', plainMeaning: 'Blood sugar measured after fasting; above the sample reference range.' },
    { id: 'vitamin-d', name: 'Vitamin D', plainName: 'Bone-Support Vitamin', value: 16, unit: 'ng/mL', refRange: '30–100', status: 'amber', plainMeaning: 'A vitamin supporting bones; below the sample reference range.' },
    { id: 'ldl', name: 'LDL Cholesterol', plainName: 'LDL Cholesterol', value: 142, unit: 'mg/dL', refRange: '< 100', status: 'amber', plainMeaning: 'A type of cholesterol; above the sample reference range.' },
    { id: 'hemoglobin', name: 'Hemoglobin', plainName: 'Oxygen-Carrying Protein', value: 13.8, unit: 'g/dL', refRange: '13.0–17.0', status: 'green', plainMeaning: 'The protein carrying oxygen in blood; within the sample reference range.' },
    { id: 'creatinine', name: 'Creatinine', plainName: 'Kidney Filtration Marker', value: 0.9, unit: 'mg/dL', refRange: '0.7–1.3', status: 'green', plainMeaning: 'A waste product used to assess kidney filtration; within the sample reference range.' },
  ],
};

const groups = {
  'sugar-thyroid': ['hba1c', 'fasting-glucose', 'tsh'],
  'vitamin-cholesterol': ['vitamin-d', 'ldl'],
  'hemoglobin-kidney': ['hemoglobin', 'creatinine'],
} satisfies Record<string, string[]>;

type MarkerIntent = keyof typeof groups;

interface Copy {
  disclaimer: string;
  confirmation: string;
  intro: string;
  review: string;
  doctor: string;
  overall: (red: number, amber: number, green: number) => string;
  chips: string[];
  questions: string[];
  labels: Record<string, string>;
  meanings: Record<string, string>;
}

const copy: Record<Language, Copy> = {
  english: {
    disclaimer: 'This is information, not a diagnosis; please consult your doctor.',
    confirmation: 'Please repeat your question or tap a suggested question. I cannot safely match that to this report.',
    intro: 'Your report shows',
    review: 'Please review the displayed reference ranges.',
    doctor: 'Ask your doctor which flagged readings need attention, what follow-up is needed, and when to repeat the tests.',
    overall: (red, amber, green) => `Your report shows ${red} red, ${amber} amber, and ${green} green markers. Please discuss the flagged readings with your doctor.`,
    chips: [
      'How are my sugar and thyroid results? Should I be concerned?',
      'Tell me about vitamin D and cholesterol',
      'Are my hemoglobin and kidney results normal?',
      'What questions should I ask my doctor?',
    ],
    questions: [
      'Which flagged readings need attention in my case?',
      'Do I need follow-up tests or changes to my routine?',
      'When should I repeat these tests?',
    ],
    labels: { hba1c: 'HbA1c (three-month sugar)', 'fasting-glucose': 'fasting sugar', tsh: 'TSH (thyroid signal)', 'vitamin-d': 'vitamin D (bone support)', ldl: 'LDL (cholesterol)', hemoglobin: 'hemoglobin (oxygen-carrying protein)', creatinine: 'creatinine (kidney marker)' },
    meanings: { hba1c: 'Average blood sugar over about three months', 'fasting-glucose': 'Blood sugar after fasting', tsh: 'A hormone that signals the thyroid', 'vitamin-d': 'A vitamin supporting bones', ldl: 'A type of cholesterol', hemoglobin: 'Protein carrying oxygen in blood', creatinine: 'Waste product used to assess kidney filtration' },
  },
  hinglish: {
    disclaimer: 'Yeh jaankari hai, diagnosis nahi; doctor se zaroor milein.',
    confirmation: 'Maaf kijiye, sawaal saaf nahi samjha. Dobara boliye ya neeche diya sawaal chuniye.',
    intro: 'Aapki report mein',
    review: 'Saath dikhayi normal range bhi dekhiye.',
    doctor: 'Doctor se poochhiye: kaunsi flagged reading par dhyaan dein, kya follow-up chahiye, aur tests dobara kab karayein?',
    overall: (red, amber, green) => `Aapki report mein ${red} laal, ${amber} peele aur ${green} hare markers hain. Flagged readings par doctor se baat kijiye.`,
    chips: [
      'Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai?',
      'Vitamin D aur cholesterol ke baare mein batao',
      'Kya mera hemoglobin aur kidney normal hai?',
      'Doctor se kya sawaal poochne chahiye?',
    ],
    questions: [
      'Mere liye kaunsi flagged readings par dhyaan dena chahiye?',
      'Kya aur tests ya routine mein badlav chahiye?',
      'Yeh tests dobara kab karwane chahiye?',
    ],
    labels: { hba1c: 'HbA1c (teen mahine ki sugar)', 'fasting-glucose': 'khaali pet sugar', tsh: 'TSH (thyroid signal)', 'vitamin-d': 'vitamin D (haddiyon ka vitamin)', ldl: 'LDL (cholesterol)', hemoglobin: 'hemoglobin (oxygen wala protein)', creatinine: 'creatinine (kidney marker)' },
    meanings: { hba1c: 'Pichhle 3 mahine ka average sugar', 'fasting-glucose': 'Khaali pet khoon ki sugar', tsh: 'Thyroid ko signal dene wala hormone', 'vitamin-d': 'Haddiyon ko sahara dene wala vitamin', ldl: 'Cholesterol ka ek prakaar', hemoglobin: 'Khoon mein oxygen le jaane wala protein', creatinine: 'Kidney ki filtering samajhne ka ek marker' },
  },
  hindi: {
    disclaimer: 'यह जानकारी है, निदान नहीं; डॉक्टर से ज़रूर मिलें।',
    confirmation: 'माफ़ कीजिए, सवाल साफ़ नहीं समझा। दोबारा बोलिए या नीचे दिया सवाल चुनिए।',
    intro: 'आपकी रिपोर्ट में',
    review: 'साथ दिखाई सामान्य सीमा भी देखिए।',
    doctor: 'डॉक्टर से पूछिए: किन चिह्नित नतीजों पर ध्यान दें, आगे कौनसी जाँच चाहिए, और जाँच दोबारा कब कराएँ?',
    overall: (red, amber, green) => `आपकी रिपोर्ट में ${red} लाल, ${amber} पीले और ${green} हरे चिह्न हैं। चिह्नित नतीजों पर डॉक्टर से बात कीजिए।`,
    chips: [
      'मेरी शुगर और थायरॉइड रिपोर्ट कैसी है? क्या चिंता की बात है?',
      'विटामिन डी और कोलेस्ट्रॉल के बारे में बताओ',
      'क्या मेरा हीमोग्लोबिन और किडनी सामान्य है?',
      'डॉक्टर से क्या सवाल पूछने चाहिए?',
    ],
    questions: [
      'मेरे लिए किन चिह्नित नतीजों पर ध्यान देना चाहिए?',
      'क्या और जाँच या दिनचर्या में बदलाव चाहिए?',
      'ये जाँच दोबारा कब करानी चाहिए?',
    ],
    labels: { hba1c: 'HbA1c (तीन महीने की शुगर)', 'fasting-glucose': 'खाली पेट शुगर', tsh: 'TSH (थायरॉइड संकेत)', 'vitamin-d': 'विटामिन डी (हड्डियों का विटामिन)', ldl: 'LDL (कोलेस्ट्रॉल)', hemoglobin: 'हीमोग्लोबिन (ऑक्सीजन वाला प्रोटीन)', creatinine: 'क्रिएटिनिन (किडनी संकेतक)' },
    meanings: { hba1c: 'पिछले तीन महीने की औसत शुगर', 'fasting-glucose': 'खाली पेट खून की शुगर', tsh: 'थायरॉइड को संकेत देने वाला हार्मोन', 'vitamin-d': 'हड्डियों को सहारा देने वाला विटामिन', ldl: 'कोलेस्ट्रॉल का एक प्रकार', hemoglobin: 'खून में ऑक्सीजन ले जाने वाला प्रोटीन', creatinine: 'किडनी की छानने की क्षमता समझने का एक संकेतक' },
  },
};

export function doctorQuestions(language: Language): string[] {
  return [...copy[language].questions];
}

export function disclaimer(language: Language): string {
  return copy[language].disclaimer;
}

export function quickTapChips(language: Language): string[] {
  return [...copy[language].chips];
}

function normalize(value: string): string {
  // Keep combining marks: stripping them corrupts Devanagari words.
  return ` ${value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim().replace(/\s+/g, ' ')} `;
}

function contains(question: string, aliases: string[]): boolean {
  return aliases.some((alias) => question.includes(normalize(alias)));
}

const aliases: Record<MarkerIntent, string[]> = {
  'sugar-thyroid': ['sugar', 'blood sugar', 'glucose', 'hba1c', 'hb a1c', 'a1c', 'diabetes', 'fasting', 'thyroid', 'tsh', 'शुगर', 'शुगर्', 'शक्कर', 'चीनी', 'मधुमेह', 'ग्लूकोज', 'ग्लूकोज़', 'थायरॉइड', 'थायराइड', 'थाइरॉइड', 'थाइराइड', 'एचबीए1सी', 'टीएसएच'],
  'vitamin-cholesterol': ['vitamin d', 'vit d', 'vit d3', 'vitamin d3', 'cholesterol', 'ldl', 'विटामिन डी', 'विटामिन d', 'कोलेस्ट्रॉल', 'कोलेस्ट्रोल', 'एलडीएल'],
  'hemoglobin-kidney': ['hemoglobin', 'haemoglobin', 'hb', 'kidney', 'kidneys', 'creatinine', 'हीमोग्लोबिन', 'हेमोग्लोबिन', 'किडनी', 'गुर्दे', 'गुर्दा', 'क्रिएटिनिन'],
};

function matchIntent(raw: string): Intent | null {
  // Speech transcripts may split HbA1c into "Hb A1c"; do not also match "Hb" as hemoglobin.
  const question = normalize(raw).replace(/\bhb a1c\b/gu, 'hba1c');
  if (contains(question, ['noise', 'noisy', 'inaudible', 'unclear', 'silence', 'शोर', 'अस्पष्ट'])) return null;
  // This deterministic explainer does not answer treatment/dosage/diagnosis questions.
  if (contains(question, ['dose', 'dosage', 'medicine', 'medication', 'prescribe', 'cure', 'diagnose', 'diagnosis', 'treatment', 'stop taking', 'दवा', 'दवाई', 'खुराक', 'इलाज', 'dawai', 'dawa', 'ilaaj'])) return null;
  if (contains(question, ['doctor', 'doctors', 'doktar', 'डॉक्टर', 'डाक्टर', 'चिकित्सक'])) return 'doctor';
  if (contains(question, ['overall', 'summary', 'summarize', 'summarise', 'poori report', 'puri report', 'saari report', 'पूरी रिपोर्ट', 'सारांश', 'सार'])) return 'overall';
  const matches = (Object.keys(aliases) as MarkerIntent[]).filter((intent) => contains(question, aliases[intent]));
  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0 && contains(question, ['sawaal', 'sawal', 'questions', 'सवाल'])) return 'doctor';
  return null; // Multiple unrelated groups are ambiguous; offer the chips instead of guessing.
}

function confirmation(language: Language): Answer {
  const local = copy[language];
  return withDemoAudio({
    status: 'needs_confirmation', needsConfirmation: true, language, intent: null,
    spokenText: `${local.confirmation} ${local.disclaimer}`, disclaimer: local.disclaimer,
    jargonNotes: [], highlightedMarkerIds: [], suggestedDoctorQuestions: [], quickTapChips: quickTapChips(language),
  });
}

/** Pure, offline response builder. All values come from the supplied active report. */
export function answerDemo(report: Report, question: string, language: Language, confidence?: number): Answer {
  const intent = confidence !== undefined && confidence < 0.6 ? null : matchIntent(question);
  if (!intent) return confirmation(language);
  const local = copy[language];
  let markers;
  let content: string;
  if (intent === 'doctor' || intent === 'overall') {
    markers = report.biomarkers.filter((marker) => marker.status !== 'green');
    const count = (status: string) => report.biomarkers.filter((marker) => marker.status === status).length;
    content = intent === 'doctor' ? local.doctor : local.overall(count('red'), count('amber'), count('green'));
  } else {
    const ids = groups[intent];
    markers = ids.map((id) => report.biomarkers.find((marker) => marker.id === id));
    // Never fill a missing marker with the sample value, or claim a partial group is complete.
    if (markers.some((marker) => !marker)) return confirmation(language);
    const readings = markers.map((marker) => `${local.labels[marker!.id]}: ${marker!.value} ${marker!.unit}`);
    content = `${local.intro} ${readings.join('; ')}. ${local.review}`;
  }
  const spokenText = `${content} ${local.disclaimer}`;
  // <=48 words targets <25s at 120 words/min; actual timing depends on the browser voice.
  // Unusually long supplied units must not silently produce a long or truncated medical answer.
  if (spokenText.split(/\s+/u).length > 48) return confirmation(language);
  const present = markers.filter((marker) => marker !== undefined);
  return withDemoAudio({
    status: 'ok', needsConfirmation: false, language, intent, spokenText, disclaimer: local.disclaimer,
    jargonNotes: present.map((marker) => ({
      term: marker.name,
      meaning: Object.hasOwn(local.meanings, marker.id) ? local.meanings[marker.id]! : marker.plainName,
    })),
    highlightedMarkerIds: present.map((marker) => marker.id),
    suggestedDoctorQuestions: doctorQuestions(language), quickTapChips: quickTapChips(language),
  });
}
