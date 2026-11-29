export type CouncilLanguageId = 'en' | 'mr' | 'hi' | 'ta' | 'kn' | 'ml' | 'te' | 'bn' | 'gu';

export interface CouncilLanguage {
  id: CouncilLanguageId;
  name: string;
  nativeName: string;
  locale: string;
  script: string;
}

export const COUNCIL_LANGUAGES: CouncilLanguage[] = [
  { id: 'en', name: 'English', nativeName: 'English', locale: 'en-IN', script: 'Latin' },
  { id: 'mr', name: 'Marathi', nativeName: 'मराठी', locale: 'mr-IN', script: 'Devanagari' },
  { id: 'hi', name: 'Hindi', nativeName: 'हिन्दी', locale: 'hi-IN', script: 'Devanagari' },
  { id: 'ta', name: 'Tamil', nativeName: 'தமிழ்', locale: 'ta-IN', script: 'Tamil' },
  { id: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', locale: 'kn-IN', script: 'Kannada' },
  { id: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', locale: 'ml-IN', script: 'Malayalam' },
  { id: 'te', name: 'Telugu', nativeName: 'తెలుగు', locale: 'te-IN', script: 'Telugu' },
  { id: 'bn', name: 'Bengali', nativeName: 'বাংলা', locale: 'bn-IN', script: 'Bengali' },
  { id: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', locale: 'gu-IN', script: 'Gujarati' }
];

export function getCouncilLanguage(id: string): CouncilLanguage {
  return COUNCIL_LANGUAGES.find(language => language.id === id) || COUNCIL_LANGUAGES[0];
}

// Examples demonstrate register only. The model should still answer the founder's actual question.
const everydayExamples: Record<Exclude<CouncilLanguageId, 'en'>, string> = {
  ta: 'இந்த வாரம் மூன்று வாடிக்கையாளர்களிடம் பேசிப் பாருங்கள். இப்போது இந்தப் பிரச்சினையை எப்படி சமாளிக்கிறார்கள் என்று கேளுங்கள்.',
  kn: 'ಈ ವಾರ ಮೂವರು ಗ್ರಾಹಕರ ಜೊತೆ ಮಾತನಾಡಿ. ಈಗ ಈ ಸಮಸ್ಯೆಯನ್ನು ಹೇಗೆ ನಿಭಾಯಿಸುತ್ತಿದ್ದಾರೆ ಅಂತ ಕೇಳಿ.',
  ml: 'ഈ ആഴ്ച മൂന്ന് ഉപഭോക്താക്കളോട് സംസാരിച്ചുനോക്കൂ. ഈ പ്രശ്നം ഇപ്പോൾ അവർ എങ്ങനെ കൈകാര്യം ചെയ്യുന്നു എന്ന് ചോദിക്കൂ.',
  te: 'ఈ వారం ముగ్గురు కస్టమర్లతో మాట్లాడి చూడండి. ఈ సమస్యను ఇప్పుడు వాళ్లు ఎలా పరిష్కరిస్తున్నారో అడగండి.',
  mr: 'या आठवड्यात तीन ग्राहकांशी बोलून बघा. सध्या ते ही अडचण कशी सोडवतात ते विचारा.',
  bn: 'এই সপ্তাহে তিনজন গ্রাহকের সঙ্গে কথা বলে দেখুন। এখন তাঁরা সমস্যাটা কীভাবে সামলাচ্ছেন, সেটা জিজ্ঞেস করুন।',
  hi: 'इस हफ़्ते तीन ग्राहकों से बात करके देखिए। पूछिए कि वे अभी इस दिक्कत को कैसे संभालते हैं।',
  gu: 'આ અઠવાડિયે ત્રણ ગ્રાહકો સાથે વાત કરી જુઓ. અત્યારે તેઓ આ સમસ્યા કેવી રીતે ઉકેલે છે એ પૂછો.'
};

export function getReplyLanguageGuide(language: CouncilLanguage): string {
  const instruction = `Reply in ${language.name} (${language.nativeName}) using ${language.script} script.`;
  if (language.id === 'en') return instruction;
  const example = everydayExamples[language.id];
  return `${instruction} Use modern, everyday ${language.name}, as a respectful colleague would speak to a founder. Use short sentences, familiar words and polite forms of address. Avoid literary, archaic, bureaucratic or artificially pure vocabulary, as well as slang, strongly regional expressions and overly familiar forms of address. Keep familiar startup terms in English when founders commonly use them that way. Keep the advisor's personality through emphasis and phrasing. Match this register without reusing the sample's advice unless relevant: "${example}"`;
}

export function usesReplyScript(text: unknown, id: CouncilLanguageId): text is string {
  if (typeof text !== 'string' || !text.trim()) return false;
  const script = getCouncilLanguage(id).script;
  return new RegExp(`\\p{Script=${script}}`, 'u').test(text);
}

/** Detect language from text using Unicode scripts, with a browser language model when available. */
export function detectCouncilLanguage(text: string): CouncilLanguageId {
  const scripts: Array<[CouncilLanguageId, RegExp]> = [
    ['ta', /[\u0B80-\u0BFF]/g], ['kn', /[\u0C80-\u0CFF]/g], ['ml', /[\u0D00-\u0D7F]/g],
    ['te', /[\u0C00-\u0C7F]/g], ['bn', /[\u0980-\u09FF]/g], ['gu', /[\u0A80-\u0AFF]/g]
  ];
  let best: { id: CouncilLanguageId; count: number } = { id: 'en', count: 0 };
  for (const [id, expression] of scripts) {
    const count = (text.match(expression) || []).length;
    if (count > best.count) best = { id, count };
  }
  const devanagari = (text.match(/[\u0900-\u097F]/g) || []).length;
  if (devanagari > best.count) {
    const marathi = (text.match(/(?:आहे|आहेत|नाही|माझा|माझी|माझे|करतो|करते|साठी|मला|तुम्ही|आम्ही|व्यवसाय|ग्राहक)/g) || []).length;
    const hindi = (text.match(/(?:है|हैं|नहीं|मेरा|मेरी|मेरे|करता|करती|लिए|मुझे|आप|हम|व्यवसाय|ग्राहक)/g) || []).length;
    best = { id: marathi > hindi ? 'mr' : 'hi', count: devanagari };
  }
  return best.count ? best.id : 'en';
}

export async function detectCouncilLanguageAsync(text: string): Promise<CouncilLanguageId> {
  const fallback = detectCouncilLanguage(text);
  if (!text.trim()) return 'en';
  const Detector = (window as any).LanguageDetector;
  if (!Detector?.create) return fallback;
  const request = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const detect = async () => {
    try {
      const detector = await Detector.create({ expectedInputLanguages: COUNCIL_LANGUAGES.map(language => language.id), signal: request.signal });
      try {
        const results = await detector.detect(text);
        const match = COUNCIL_LANGUAGES.find(language => results?.[0]?.detectedLanguage?.toLowerCase().split('-')[0] === language.id);
        return match && (results[0].confidence ?? 0) >= 0.55 ? match.id : fallback;
      } finally { detector.destroy?.(); }
    } catch { return fallback; }
  };
  try {
    return await Promise.race([detect(), new Promise<CouncilLanguageId>(resolve => {
      timer = setTimeout(() => { request.abort(); resolve(fallback); }, 1200);
    })]);
  } finally { clearTimeout(timer); }
}

type LocalizedFallback = { council: Record<string, string>; verdict: string; actions: string[] };

const NON_ENGLISH_FALLBACKS: Partial<Record<CouncilLanguageId, LocalizedFallback>> = {
  mr: {
    council: {
      jarvis: 'या टप्प्यावर लागू होणारे स्थानिक नियम, करार आणि बौद्धिक संपदेचे हक्क तपासा. महत्त्वाच्या कायदेशीर निर्णयांसाठी तज्ज्ञांचा सल्ला घ्या.',
      friday: 'या आठवड्यात एक छोटा नमुना किंवा चाचणी तयार करा. ग्राहकांचा प्रतिसाद मिळाल्यावर पुढची वैशिष्ट्ये ठरवा.',
      edith: 'ग्राहक कोण आहे, तो सध्या कोणता पर्याय वापरतो आणि तो पैसे देईल का हे आधी तपासा. गुंतवणूक हा निधीचा एकमेव मार्ग नाही.',
      dume: 'तुमचा प्रवास तुमचा आहे. ऊर्जा कमी असल्यास आजचे काम लहान ठेवा आणि स्वतःला विश्रांतीसाठी वेळ द्या.',
      ultron: 'सर्वात मोठा धोका म्हणजे ग्राहकांची खरी मागणी गृहीत धरणे. खर्च वाढवण्याआधी छोट्या चाचणीतून मागणी तपासा.'
    },
    verdict: 'ग्राहकांच्या सर्वात महत्त्वाच्या गरजेची छोटी चाचणी घ्या; पुरावा मिळाल्यावरच पुढील गुंतवणूक करा.',
    actions: ['या आठवड्यात करता येईल अशी एक छोटी चाचणी निवडा.', 'किमान तीन संभाव्य ग्राहकांशी त्यांच्या सध्याच्या समस्येबद्दल बोला.', 'निकाल आणि पुढचा टप्पा तुमच्या evaluation sheet मध्ये नोंदवा.']
  },
  hi: {
    council: {
      jarvis: 'इस चरण में लागू स्थानीय नियमों, समझौतों और बौद्धिक संपदा के अधिकारों की जाँच करें। बड़े कानूनी फैसलों के लिए योग्य विशेषज्ञ से सलाह लें।',
      friday: 'इस हफ्ते एक छोटा नमूना या प्रयोग बनाइए। ग्राहकों की प्रतिक्रिया मिलने के बाद ही अगली सुविधाएँ जोड़ें।',
      edith: 'पहले पता करें कि ग्राहक कौन है, वह अभी क्या विकल्प इस्तेमाल करता है और क्या वह इसके लिए भुगतान करेगा। निवेश ही पूँजी का एकमात्र रास्ता नहीं है।',
      dume: 'आपकी यात्रा आपकी अपनी है। ऊर्जा कम हो तो आज का काम छोटा रखें और आराम के लिए भी समय निकालें।',
      ultron: 'सबसे बड़ा जोखिम यह मान लेना है कि ग्राहक को यह सचमुच चाहिए। खर्च बढ़ाने से पहले छोटे प्रयोग से माँग जाँचें।'
    },
    verdict: 'ग्राहक की सबसे अहम ज़रूरत को छोटे प्रयोग से जाँचें; प्रमाण मिलने के बाद ही आगे निवेश करें।',
    actions: ['इस हफ्ते पूरा हो सकने वाला एक छोटा प्रयोग चुनें।', 'कम से कम तीन संभावित ग्राहकों से उनकी मौजूदा समस्या पर बात करें।', 'नतीजा और अगला कदम अपनी evaluation sheet में लिखें।']
  },
  ta: {
    council: {
      jarvis: 'இந்த கட்டத்தில் எந்த விதிகள் பொருந்தும் என்று பாருங்கள். முக்கியமான ஒப்பந்தத்தில் கையெழுத்திடும் முன் ஒரு நிபுணரிடம் பேசுங்கள்.',
      friday: 'இந்த வாரம் ஒரு சின்ன மாதிரியை செய்து பாருங்கள். பயன்படுத்தியவர்களின் கருத்தைக் கேட்டு, அடுத்து என்ன சேர்க்கலாம் என்று முடிவு செய்யுங்கள்.',
      edith: 'யாருக்கு இது தேவை, இப்போது என்ன பயன்படுத்துகிறார்கள், இதற்குப் பணம் கொடுப்பார்களா என்று தெரிந்துகொள்ளுங்கள்.',
      dume: 'இன்று ஆற்றல் குறைவாக இருந்தால், முடிக்கக்கூடிய ஒரு வேலையை மட்டும் எடுத்துக்கொள்ளுங்கள். ஓய்வுக்கும் நேரம் வையுங்கள்.',
      ultron: 'மக்களுக்கு இது தேவை என்று ஊகித்துச் செலவு செய்யாதீர்கள். முதலில் ஒரு சின்ன சோதனையில் அதைத் தெரிந்துகொள்ளுங்கள்.'
    },
    verdict: 'வாடிக்கையாளர்களுக்கு என்ன தேவை என்பதை முதலில் ஒரு சின்ன சோதனையில் பாருங்கள். அதன் முடிவைப் பார்த்து அடுத்த செலவை முடிவு செய்யுங்கள்.',
    actions: ['இந்த வாரம் முடிக்கக்கூடிய ஒரு சோதனையைத் தேர்வு செய்யுங்கள்.', everydayExamples.ta, 'என்ன தெரிந்தது, அடுத்து என்ன செய்வீர்கள் என்பதை evaluation sheet-ல் எழுதுங்கள்.']
  },
  kn: {
    council: {
      jarvis: 'ಈ ಹಂತಕ್ಕೆ ಅನ್ವಯಿಸುವ ಸ್ಥಳೀಯ ನಿಯಮಗಳು, ಒಪ್ಪಂದಗಳು ಮತ್ತು ಬೌದ್ಧಿಕ ಆಸ್ತಿ ಹಕ್ಕುಗಳನ್ನು ಪರಿಶೀಲಿಸಿ. ಪ್ರಮುಖ ಕಾನೂನು ನಿರ್ಧಾರಗಳಿಗೆ ತಜ್ಞರ ಸಲಹೆ ಪಡೆಯಿರಿ.',
      friday: 'ಈ ವಾರ ಒಂದು ಸಣ್ಣ ಮಾದರಿ ಅಥವಾ ಪ್ರಯೋಗವನ್ನು ನಿರ್ಮಿಸಿ. ಗ್ರಾಹಕರ ಪ್ರತಿಕ್ರಿಯೆ ಬಂದ ನಂತರವೇ ಮುಂದಿನ ವೈಶಿಷ್ಟ್ಯಗಳನ್ನು ಸೇರಿಸಿ.',
      edith: 'ಗ್ರಾಹಕರು ಯಾರು, ಅವರು ಈಗ ಯಾವ ಪರ್ಯಾಯ ಬಳಸುತ್ತಾರೆ ಮತ್ತು ಇದಕ್ಕೆ ಹಣ ಕೊಡುತ್ತಾರೆಯೇ ಎಂದು ಮೊದಲು ತಿಳಿಯಿರಿ. ಹೂಡಿಕೆಯೇ ಏಕೈಕ ಹಣಕಾಸಿನ ಮಾರ್ಗವಲ್ಲ.',
      dume: 'ನಿಮ್ಮ ಪ್ರಯಾಣ ನಿಮ್ಮದೇ. ಶಕ್ತಿ ಕಡಿಮೆಯಿದ್ದರೆ ಇಂದಿನ ಕೆಲಸವನ್ನು ಚಿಕ್ಕದಾಗಿಸಿ, ವಿಶ್ರಾಂತಿಗೂ ಸಮಯ ನೀಡಿ.',
      ultron: 'ಗ್ರಾಹಕರಿಗೆ ಇದು ನಿಜವಾಗಿಯೂ ಬೇಕೆಂದು ಊಹಿಸುವುದೇ ದೊಡ್ಡ ಅಪಾಯ. ವೆಚ್ಚ ಹೆಚ್ಚಿಸುವ ಮೊದಲು ಸಣ್ಣ ಪ್ರಯೋಗದಿಂದ ಬೇಡಿಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.'
    },
    verdict: 'ಗ್ರಾಹಕರ ಅತ್ಯಂತ ಮುಖ್ಯ ಅಗತ್ಯವನ್ನು ಸಣ್ಣ ಪ್ರಯೋಗದಿಂದ ಪರಿಶೀಲಿಸಿ; ಸಾಕ್ಷ್ಯ ಸಿಕ್ಕ ನಂತರವೇ ಮುಂದಿನ ಹೂಡಿಕೆ ಮಾಡಿ.',
    actions: ['ಈ ವಾರ ಪೂರ್ಣಗೊಳಿಸಬಹುದಾದ ಒಂದು ಸಣ್ಣ ಪ್ರಯೋಗವನ್ನು ಆರಿಸಿ.', 'ಕನಿಷ್ಠ ಮೂವರು ಸಂಭಾವ್ಯ ಗ್ರಾಹಕರಿಂದ ಅವರ ಈಗಿನ ಸಮಸ್ಯೆಯನ್ನು ತಿಳಿಯಿರಿ.', 'ಫಲಿತಾಂಶ ಮತ್ತು ಮುಂದಿನ ಹಂತವನ್ನು evaluation sheet-ನಲ್ಲಿ ದಾಖಲಿಸಿ.']
  },
  ml: {
    council: {
      jarvis: 'ഈ ഘട്ടത്തിന് ബാധകമായ പ്രാദേശിക നിയമങ്ങളും കരാറുകളും ബൗദ്ധിക സ്വത്തവകാശങ്ങളും പരിശോധിക്കുക. പ്രധാന നിയമ തീരുമാനങ്ങൾക്ക് വിദഗ്ധോപദേശം തേടുക.',
      friday: 'ഈ ആഴ്ച ഒരു ചെറിയ മാതൃകയോ പരീക്ഷണമോ തയ്യാറാക്കുക. ഉപഭോക്തൃ പ്രതികരണം ലഭിച്ചശേഷം മാത്രം അടുത്ത സവിശേഷതകൾ ചേർക്കുക.',
      edith: 'ഉപഭോക്താവ് ആരാണ്, ഇപ്പോൾ ഏത് പകരം മാർഗമാണ് ഉപയോഗിക്കുന്നത്, ഇതിന് പണം നൽകുമോ എന്നിവ ആദ്യം മനസ്സിലാക്കുക. നിക്ഷേപം മാത്രമല്ല ധനസമാഹരണ മാർഗം.',
      dume: 'നിങ്ങളുടെ യാത്ര നിങ്ങളുടേതാണ്. ഊർജം കുറവാണെങ്കിൽ ഇന്നത്തെ ജോലി ചെറുതാക്കുകയും വിശ്രമത്തിന് സമയം കണ്ടെത്തുകയും ചെയ്യുക.',
      ultron: 'ഉപഭോക്താക്കൾക്ക് ഇത് ശരിക്കും വേണമെന്ന് കരുതുന്നതാണ് പ്രധാന അപകടം. ചെലവ് കൂട്ടുന്നതിന് മുമ്പ് ചെറിയ പരീക്ഷണത്തിലൂടെ ആവശ്യം പരിശോധിക്കുക.'
    },
    verdict: 'ഉപഭോക്താവിന്റെ ഏറ്റവും പ്രധാന ആവശ്യം ചെറിയ പരീക്ഷണത്തിലൂടെ പരിശോധിക്കുക; തെളിവ് ലഭിച്ചശേഷം മാത്രം അടുത്ത നിക്ഷേപം നടത്തുക.',
    actions: ['ഈ ആഴ്ച പൂർത്തിയാക്കാവുന്ന ഒരു ചെറിയ പരീക്ഷണം തിരഞ്ഞെടുക്കുക.', 'കുറഞ്ഞത് മൂന്ന് ഉപഭോക്താക്കളോട് അവരുടെ ഇപ്പോഴത്തെ പ്രശ്നത്തെക്കുറിച്ച് ചോദിക്കുക.', 'ഫലവും അടുത്ത ഘട്ടവും evaluation sheet-ൽ രേഖപ്പെടുത്തുക.']
  },
  te: {
    council: {
      jarvis: 'ఈ దశకు వర్తించే స్థానిక నియమాలు, ఒప్పందాలు, మేధో సంపత్తి హక్కులను పరిశీలించండి. ముఖ్యమైన చట్టపరమైన నిర్ణయాలకు నిపుణుల సలహా తీసుకోండి.',
      friday: 'ఈ వారం ఒక చిన్న నమూనా లేదా ప్రయోగం చేయండి. వినియోగదారుల స్పందన వచ్చిన తర్వాతే తదుపరి లక్షణాలను జోడించండి.',
      edith: 'వినియోగదారు ఎవరు, ప్రస్తుతం ఏ ప్రత్యామ్నాయం వాడుతున్నారు, దీనికి డబ్బు చెల్లిస్తారా అనేది ముందుగా తెలుసుకోండి. పెట్టుబడే ఏకైక నిధుల మార్గం కాదు.',
      dume: 'మీ ప్రయాణం మీదే. శక్తి తక్కువగా ఉంటే ఈరోజు పనిని చిన్నదిగా పెట్టుకుని విశ్రాంతికి కూడా సమయం ఇవ్వండి.',
      ultron: 'వినియోగదారులకు ఇది నిజంగా అవసరమని ముందే అనుకోవడమే పెద్ద ప్రమాదం. ఖర్చు పెంచే ముందు చిన్న ప్రయోగంతో అవసరాన్ని పరీక్షించండి.'
    },
    verdict: 'వినియోగదారుల ముఖ్యమైన అవసరాన్ని చిన్న ప్రయోగంతో పరీక్షించి, ఆధారం వచ్చిన తర్వాతే తదుపరి పెట్టుబడి పెట్టండి.',
    actions: ['ఈ వారం పూర్తి చేయగల చిన్న ప్రయోగాన్ని ఎంచుకోండి.', 'కనీసం ముగ్గురు వినియోగదారులతో వారి ప్రస్తుత సమస్య గురించి మాట్లాడండి.', 'ఫలితాన్ని, తదుపరి దశను evaluation sheet‌లో నమోదు చేయండి.']
  },
  bn: {
    council: {
      jarvis: 'এই পর্যায়ে প্রযোজ্য স্থানীয় নিয়ম, চুক্তি ও মেধাস্বত্বের অধিকার যাচাই করুন। গুরুত্বপূর্ণ আইনি সিদ্ধান্তে বিশেষজ্ঞের পরামর্শ নিন।',
      friday: 'এই সপ্তাহে একটি ছোট নমুনা বা পরীক্ষা তৈরি করুন। গ্রাহকের মতামত পাওয়ার পরেই পরের বৈশিষ্ট্য যোগ করুন।',
      edith: 'গ্রাহক কে, তিনি এখন কোন বিকল্প ব্যবহার করেন এবং এর জন্য অর্থ দেবেন কি না—আগে তা জানুন। বিনিয়োগই অর্থের একমাত্র উৎস নয়।',
      dume: 'আপনার পথ আপনার নিজের। শক্তি কম থাকলে আজকের কাজ ছোট রাখুন এবং বিশ্রামের জন্যও সময় দিন।',
      ultron: 'গ্রাহকের সত্যিই এটি দরকার—এমন ধরে নেওয়াই বড় ঝুঁকি। খরচ বাড়ানোর আগে ছোট পরীক্ষায় চাহিদা যাচাই করুন।'
    },
    verdict: 'গ্রাহকের সবচেয়ে জরুরি প্রয়োজন ছোট পরীক্ষায় যাচাই করুন; প্রমাণ পাওয়ার পরেই পরের বিনিয়োগ করুন।',
    actions: ['এই সপ্তাহে করা যায় এমন একটি ছোট পরীক্ষা বেছে নিন।', 'অন্তত তিনজন সম্ভাব্য গ্রাহকের বর্তমান সমস্যার কথা শুনুন।', 'ফলাফল ও পরের ধাপ evaluation sheet-এ লিখে রাখুন।']
  },
  gu: {
    council: {
      jarvis: 'આ તબક્કે લાગુ પડતા સ્થાનિક નિયમો, કરારો અને બૌદ્ધિક સંપદા અધિકારો તપાસો. મહત્વના કાનૂની નિર્ણયો માટે નિષ્ણાતની સલાહ લો.',
      friday: 'આ અઠવાડિયે એક નાનો નમૂનો અથવા પ્રયોગ બનાવો. ગ્રાહકોનો પ્રતિસાદ મળ્યા પછી જ આગળની સુવિધાઓ ઉમેરો.',
      edith: 'ગ્રાહક કોણ છે, તે અત્યારે કયો વિકલ્પ વાપરે છે અને તેના માટે ચૂકવણી કરશે કે નહીં તે પહેલાં જાણો. રોકાણ જ ભંડોળનો એકમાત્ર રસ્તો નથી.',
      dume: 'તમારી સફર તમારી પોતાની છે. ઊર્જા ઓછી હોય તો આજનું કામ નાનું રાખો અને આરામ માટે પણ સમય કાઢો.',
      ultron: 'ગ્રાહકોને ખરેખર આ જોઈએ છે એમ માની લેવું સૌથી મોટું જોખમ છે. ખર્ચ વધારતા પહેલાં નાના પ્રયોગથી માંગ તપાસો.'
    },
    verdict: 'ગ્રાહકની સૌથી અગત્યની જરૂરિયાત નાનકડા પ્રયોગથી તપાસો; પુરાવો મળે પછી જ આગળનું રોકાણ કરો.',
    actions: ['આ અઠવાડિયે પૂરો થઈ શકે એવો એક નાનો પ્રયોગ પસંદ કરો.', 'ઓછામાં ઓછા ત્રણ સંભવિત ગ્રાહકોની હાલની સમસ્યા જાણો.', 'પરિણામ અને આગળનું પગલું evaluation sheetમાં નોંધો.']
  }
};

export function getLocalizedCouncilFallback(languageId: CouncilLanguageId, advisorId: string): string | null {
  return NON_ENGLISH_FALLBACKS[languageId]?.council[advisorId] || null;
}

export function getLocalizedSynthesisFallback(languageId: CouncilLanguageId): { verdict: string; actions: string[] } | null {
  const fallback = NON_ENGLISH_FALLBACKS[languageId];
  return fallback ? { verdict: fallback.verdict, actions: fallback.actions } : null;
}
