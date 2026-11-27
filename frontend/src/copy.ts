import type { Language } from './contracts';

const english = {
  report: 'Active lab report', ask: 'Ask by voice', answer: 'Your voice answer',
  boli: 'Boliye', prompt: 'Tap the mic and ask in your own words.', listening: 'Listening… tap to finish',
  ready: 'Getting ready…', thinking: 'Reading your report…', chipsLabel: 'Or tap a question. No microphone needed.',
  guard: 'Let’s confirm your question', retry: 'Please say it again, or choose a question below. We won’t guess your readings.',
  micMissing: 'Microphone unavailable or silent. Please use a question below. No readings were guessed.',
  chips: ['How are my sugar and thyroid results? Should I be concerned?', 'Tell me about vitamin D and cholesterol', 'Are my hemoglobin and kidney results normal?', 'What questions should I ask my doctor?'],
  disclaimer: 'This is information, not a diagnosis; please consult your doctor.',
  play: 'Play answer', pause: 'Pause', resume: 'Resume', replay: 'Replay', speaking: 'Speaking', paused: 'Paused',
  reset: 'Reset to sample report', audioLoading: 'Preparing live audio…',
  idle: 'Ready to listen', unavailable: 'Audio is unavailable. The full answer is below.',
  markers: 'Readings in this answer', flagged: 'Flagged readings to discuss', normal: 'Reference range',
  mentioned: 'In this answer', meaning: 'In plain words', doctor: 'Questions for your doctor',
  summary: 'View / Download 1-Page Doctor PDF', empty: 'Ask about your report. Your short answer and related readings will appear here.',
  upload: '+ Upload PDF / Photo Report', overall: 'Hear the overall summary',
};
export type Copy = typeof english;
export const copy: Record<Language, Copy> = {
  english,
  hinglish: {
    report: 'Aapki active lab report', ask: 'Awaaz mein poochhiye', answer: 'Aapka jawaab',
    boli: 'Boliye', prompt: 'Mic dabayein aur apna sawaal poochhein.', listening: 'Sun rahe hain… rokne ke liye dabayein',
    ready: 'Mic taiyaar ho raha hai…', thinking: 'Report dekh rahe hain…', chipsLabel: 'Ya ek sawaal chuniye. Mic zaroori nahi.',
    guard: 'Sawaal ek baar confirm karein', retry: 'Dobara boliye ya neeche sawaal chuniye. Hum readings ka andaaza nahi lagayenge.',
    micMissing: 'Mic se saaf awaaz nahi mili. Neeche sawaal chuniye. Readings ka andaaza nahi lagaya gaya.',
    chips: ['Meri sugar aur thyroid report kaisi hai? Kya chinta ki baat hai?', 'Vitamin D aur cholesterol ke baare mein batao', 'Kya mera hemoglobin aur kidney normal hai?', 'Doctor se kya sawaal poochne chahiye?'],
    disclaimer: 'Yeh jaankari hai, diagnosis nahi; doctor se zaroor milein.',
    play: 'Jawaab suniye', pause: 'Rokiye', resume: 'Aage suniye', replay: 'Phir suniye', speaking: 'Bol rahe hain', paused: 'Ruka hua hai',
    reset: 'Sample report par wapas jaayein', audioLoading: 'Awaaz taiyaar ho rahi hai…',
    idle: 'Sunne ke liye taiyaar', unavailable: 'Audio nahi chal raha. Poora jawaab neeche padhein.',
    markers: 'Jawaab se judi readings', flagged: 'Doctor se in readings par baat karein', normal: 'Reference range',
    mentioned: 'Is jawaab mein', meaning: 'Aasaan shabdon mein', doctor: 'Doctor se poochhein',
    summary: '1-Page Doctor PDF dekhein / download karein', empty: 'Report ke baare mein poochhiye. Chhota jawaab aur judi readings yahan dikhenge.',
    upload: '+ Upload PDF / Photo Report', overall: 'Poori report ka saar suniye',
  },
  hindi: {
    report: 'आपकी लैब रिपोर्ट', ask: 'आवाज़ में पूछिए', answer: 'आपका जवाब',
    boli: 'बोलिए', prompt: 'माइक दबाएँ और अपना सवाल पूछें।', listening: 'सुन रहे हैं… रोकने के लिए दबाएँ',
    ready: 'माइक तैयार हो रहा है…', thinking: 'रिपोर्ट देख रहे हैं…', chipsLabel: 'या एक सवाल चुनिए। माइक ज़रूरी नहीं।',
    guard: 'सवाल एक बार पक्का करें', retry: 'दोबारा बोलिए या नीचे सवाल चुनिए। हम नतीजों का अंदाज़ा नहीं लगाएँगे।',
    micMissing: 'माइक से साफ़ आवाज़ नहीं मिली। नीचे सवाल चुनिए। नतीजों का अंदाज़ा नहीं लगाया गया।',
    chips: ['मेरी शुगर और थायरॉइड रिपोर्ट कैसी है? क्या चिंता की बात है?', 'विटामिन डी और कोलेस्ट्रॉल के बारे में बताओ', 'क्या मेरा हीमोग्लोबिन और किडनी सामान्य है?', 'डॉक्टर से क्या सवाल पूछने चाहिए?'],
    disclaimer: 'यह जानकारी है, निदान नहीं; डॉक्टर से ज़रूर मिलें।',
    play: 'जवाब सुनिए', pause: 'रोकिए', resume: 'आगे सुनिए', replay: 'फिर सुनिए', speaking: 'बोल रहे हैं', paused: 'रुका हुआ है',
    reset: 'नमूना रिपोर्ट पर वापस जाएँ', audioLoading: 'आवाज़ तैयार हो रही है…',
    idle: 'सुनने के लिए तैयार', unavailable: 'आवाज़ उपलब्ध नहीं है। पूरा जवाब नीचे पढ़ें।',
    markers: 'जवाब से जुड़े नतीजे', flagged: 'डॉक्टर से इन नतीजों पर बात करें', normal: 'सामान्य सीमा',
    mentioned: 'इस जवाब में', meaning: 'आसान शब्दों में', doctor: 'डॉक्टर से पूछें',
    summary: '1-पेज डॉक्टर PDF देखें / डाउनलोड करें', empty: 'रिपोर्ट के बारे में पूछिए। छोटा जवाब और जुड़े नतीजे यहाँ दिखेंगे।',
    upload: '+ PDF / फोटो रिपोर्ट अपलोड करें', overall: 'पूरी रिपोर्ट का सार सुनिए',
  },
};
export const questions: Record<Language, string[]> = {
  english: ['Which flagged readings need attention in my case?', 'Do I need follow-up tests or changes to my routine?', 'When should I repeat these tests?'],
  hinglish: ['Mere liye kaunsi flagged readings par dhyaan dena chahiye?', 'Kya aur tests ya routine mein badlav chahiye?', 'Yeh tests dobara kab karwane chahiye?'],
  hindi: ['मेरे लिए किन चिह्नित नतीजों पर ध्यान देना चाहिए?', 'क्या और जाँच या दिनचर्या में बदलाव चाहिए?', 'ये जाँच दोबारा कब करानी चाहिए?'],
};
