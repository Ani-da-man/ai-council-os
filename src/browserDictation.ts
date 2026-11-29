type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface DictationSession {
  stop(): void;
  cancel(): void;
}

interface DictationCallbacks {
  onListening(): void;
  onTranscript(text: string): void;
  onFinish(message?: string): void;
}

const errorMessages: Record<string, string> = {
  'not-allowed': 'Allow microphone access in your browser and system settings, then click the mic again.',
  'service-not-allowed': 'This browser is blocking live dictation. Try Gemini transcription or open the app in Chrome or Edge.',
  'audio-capture': 'No microphone is available. Connect a mic or check your system input settings.',
  'language-not-supported': 'Live dictation is unavailable for this language in your browser. Try Gemini transcription.',
  network: 'The browser speech service could not connect. Try again or use Gemini transcription.'
};

export function startBrowserDictation(locale: string, callbacks: DictationCallbacks): DictationSession | null {
  const browser = window as Window & {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
  if (!Recognition) return null;

  const recognition = new Recognition();
  recognition.lang = locale;
  recognition.continuous = true;
  recognition.interimResults = true;
  let committed = '';
  let finalText = '';
  let preview = '';
  let emptyEnds = 0;
  let stopping = false;
  let done = false;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let stopTimeout: ReturnType<typeof setTimeout> | undefined;
  let startTimeout: ReturnType<typeof setTimeout> | undefined;

  const join = (...parts: string[]) => parts.map(part => part.trim()).filter(Boolean).join(' ');
  const release = () => {
    done = true;
    clearTimeout(restart);
    clearTimeout(stopTimeout);
    clearTimeout(startTimeout);
    recognition.onstart = recognition.onresult = recognition.onerror = recognition.onend = null;
  };
  const finish = (message?: string) => {
    if (done) return;
    const text = join(committed, finalText, preview);
    release();
    try { recognition.abort(); } catch { /* The browser already closed the session. */ }
    if (text) callbacks.onTranscript(text);
    callbacks.onFinish(message);
  };
  const start = () => {
    startTimeout = setTimeout(() => finish('The microphone did not start. Check browser permissions or try Gemini transcription.'), 12000);
    try { recognition.start(); }
    catch (error) { clearTimeout(startTimeout); throw error; }
  };
  recognition.onstart = () => {
    clearTimeout(startTimeout);
    if (!stopping) callbacks.onListening();
  };
  recognition.onresult = ({ results }) => {
    const entries = Array.from(results);
    finalText = join(...entries.filter(result => result.isFinal).map(result => result[0].transcript));
    preview = join(...entries.filter(result => !result.isFinal).map(result => result[0].transcript));
    callbacks.onTranscript(join(committed, finalText, preview));
  };
  recognition.onerror = ({ error }) => {
    if (error === 'no-speech' || (stopping && error === 'aborted')) return;
    finish(errorMessages[error] || 'Live dictation stopped. Click the mic to try again.');
  };
  recognition.onend = () => {
    clearTimeout(startTimeout);
    if (stopping) return finish();
    const captured = join(finalText, preview);
    committed = join(committed, captured);
    finalText = preview = '';
    emptyEnds = captured ? 0 : emptyEnds + 1;
    if (emptyEnds >= 2) return finish('No speech was detected. Check your microphone input, then click to try again.');
    restart = setTimeout(() => {
      restart = undefined;
      try { start(); }
      catch { finish('Dictation could not reconnect. Click the mic to continue.'); }
    }, 240);
  };
  start();

  return {
    stop() {
      if (done || stopping) return;
      stopping = true;
      if (restart !== undefined) return finish();
      stopTimeout = setTimeout(() => finish(), 1800);
      try { recognition.stop(); } catch { finish(); }
    },
    cancel() {
      if (done) return;
      release();
      try { recognition.abort(); } catch { /* The browser already closed the session. */ }
    }
  };
}
