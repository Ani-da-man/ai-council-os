import type { CouncilLanguage } from './councilLanguages';

const profiles: Record<string, { voice: string; gender?: 'male' | 'female'; rate: number; pitch: number; style: string }> = {
  jarvis: { voice: 'Charon', gender: 'male', rate: 0.94, pitch: 0.93, style: 'A composed chief of staff. Measured, precise and quietly reassuring, with short pauses before decisions.' },
  friday: { voice: 'Laomedeia', gender: 'female', rate: 1.06, pitch: 1.08, style: 'An energetic product teammate. Curious and upbeat, with crisp emphasis on the next experiment.' },
  edith: { voice: 'Autonoe', gender: 'female', rate: 0.97, pitch: 1.04, style: 'A thoughtful strategist. Clear and confident, with natural pauses to distinguish evidence from guesses.' },
  dume: { voice: 'Achird', gender: 'male', rate: 0.89, pitch: 1.02, style: 'A warm, patient mentor. Gentle and conversational, with a relaxed pace and room between ideas.' },
  ultron: { voice: 'Orus', gender: 'male', rate: 0.91, pitch: 0.83, style: 'A stern but fair colleague. Firm, grounded and direct, with understated emphasis on risks. Keep the delivery humane.' },
  directive: { voice: 'Sulafat', rate: 0.95, pitch: 1, style: 'A calm facilitator with clear diction and a natural pause between action items.' }
};

export function getSpeechProfile(personaId: string) {
  return profiles[personaId] || profiles.directive;
}

// Named voices are only considered if the browser actually exposes them.
// https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support#text-to-speech
const microsoftVoices: Partial<Record<CouncilLanguage['id'], Record<'male' | 'female', string[]>>> = {
  ta: { male: ['valluvar', 'kumar', 'surya', 'anbu'], female: ['pallavi', 'saranya', 'kani', 'venba'] },
  te: { male: ['mohan'], female: ['shruti'] },
  kn: { male: ['gagan'], female: ['sapna'] },
  ml: { male: ['midhun'], female: ['sobhana'] },
  mr: { male: ['manohar'], female: ['aarohi'] },
  gu: { male: ['niranjan'], female: ['dhwani'] },
  bn: { male: ['bashkar'], female: ['tanishaa', 'nabanita'] },
  hi: { male: ['madhur', 'aarav', 'arjun', 'kunal', 'rehaan'], female: ['swara', 'ananya', 'aarti', 'kavya'] }
};

export function findDeviceVoice(voices: SpeechSynthesisVoice[], language: CouncilLanguage, personaId: string) {
  const { gender } = getSpeechProfile(personaId);
  const matching = voices.filter(voice => {
    if (voice.lang.toLowerCase().split(/[-_]/)[0] !== language.id) return false;
    if (!gender) return true;
    const labels = voice.name.toLowerCase().match(/\b(?:male|female)\b/g);
    if (labels?.length) return labels.every(label => label === gender);
    const identifier = `${voice.name} ${voice.voiceURI}`.toLowerCase();
    if (!/microsoft|neural/.test(identifier)) return false;
    const names = identifier.split(/[^a-z]+/);
    return microsoftVoices[language.id]?.[gender].some(name => names.includes(name) || names.includes(`${name}neural`)) || false;
  });
  matching.sort((a, b) => a.voiceURI.localeCompare(b.voiceURI));
  return matching.find(voice => voice.lang.toLowerCase().replace('_', '-') === language.locale.toLowerCase()) || matching[0];
}

export async function generateCouncilSpeech(text: string, language: CouncilLanguage, personaId: string, key: string, signal: AbortSignal) {
  try {
    return await requestCouncilSpeech('gemini-3.8-flash-tts', text, language, personaId, key, signal);
  } catch (error) {
    if (signal.aborted || (error instanceof SpeechRequestError && ![403, 404, 429, 500, 502, 503, 504].includes(error.status))) {
      throw error;
    }
    return requestCouncilSpeech('gemini-3.8-flash-lite-tts', text, language, personaId, key, signal);
  }
}

class SpeechRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Speech request returned HTTP ${status}`);
    this.status = status;
  }
}

async function requestCouncilSpeech(model: string, text: string, language: CouncilLanguage, personaId: string, key: string, signal: AbortSignal) {
  const profile = getSpeechProfile(personaId);
  const delivery = language.id === 'en'
    ? 'Speak naturally in English.'
    : `Speak in contemporary, everyday ${language.name} with a polite conversational delivery.`;
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal,
    body: JSON.stringify({
      model,
      input: [{
        type: 'user_input',
        content: [{
          type: 'text',
          text,
          annotations: [{
            type: 'speech_metadata',
            style: `${profile.style} ${delivery} Use natural pauses and human cadence. Read the reply as written. Preserve names and words from other languages.`
          }]
        }]
      }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: profile.voice }] }
    })
  });
  if (!response.ok) throw new SpeechRequestError(response.status);
  const result = await response.json();
  const part = result.steps?.filter((step: { type: string }) => step.type === 'model_output')
    .flatMap((step: { content?: unknown[] }) => step.content || [])
    .find((item: { type: string; data?: string }) => item.type === 'audio' && item.data);
  if (!part?.data) throw new Error('Speech response had no audio');
  return new Blob([Uint8Array.from(atob(part.data), character => character.charCodeAt(0))], { type: 'audio/wav' });
}
