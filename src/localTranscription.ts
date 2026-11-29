import type { CouncilLanguageId } from './councilLanguages';

let worker: Worker | undefined;

export async function transcribeOnDevice(
  blob: Blob,
  language: CouncilLanguageId | undefined,
  signal: AbortSignal,
  onProgress: (message: string) => void
): Promise<{ text: string; language: CouncilLanguageId }> {
  if (!blob.size) throw new Error('No audio was recorded.');
  const decoder = new AudioContext();
  let recording: AudioBuffer;
  try { recording = await decoder.decodeAudioData(await blob.arrayBuffer()); }
  finally { await decoder.close(); }
  signal.throwIfAborted();

  const rate = 16000;
  const mixer = new OfflineAudioContext(1, Math.max(1, Math.ceil(recording.duration * rate)), rate);
  const source = mixer.createBufferSource();
  source.buffer = recording;
  source.connect(mixer.destination);
  source.start();
  const audio = (await mixer.startRendering()).getChannelData(0).slice();
  signal.throwIfAborted();
  if (audio.length < rate / 2 || !audio.some(value => Math.abs(value) > 0.008)) {
    throw new Error('No clear speech was detected. Speak for a few seconds and try again.');
  }

  return new Promise((resolve, reject) => {
    const active = worker ||= new Worker(new URL('./localTranscription.worker.ts', import.meta.url), { type: 'module' });
    const cleanup = () => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      active.onmessage = null;
      active.onerror = null;
    };
    const stop = (error: unknown) => {
      cleanup();
      active.terminate();
      if (worker === active) worker = undefined;
      reject(error);
    };
    const abort = () => stop(signal.reason);
    const timeout = setTimeout(() => stop(new Error('Local speech processing timed out. Select a language for browser dictation or try again.')), 180000);
    signal.addEventListener('abort', abort, { once: true });
    active.onerror = () => stop(new Error('The local speech model could not start. Select a language for browser dictation or try again.'));
    active.onmessage = ({ data }) => {
      if (data.type === 'progress') return onProgress(data.message);
      if (data.type === 'error') return stop(new Error(data.message));
      cleanup();
      resolve({ text: data.text, language: data.language });
    };
    try { active.postMessage({ audio, language }, [audio.buffer]); } catch (error) { stop(error); }
  });
}
