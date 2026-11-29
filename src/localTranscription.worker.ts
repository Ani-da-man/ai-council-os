import { env, LogitsProcessor, LogitsProcessorList, pipeline } from '@huggingface/transformers';
import { COUNCIL_LANGUAGES, type CouncilLanguageId } from './councilLanguages';

type Transcriber = Awaited<ReturnType<typeof loadModel>>;
let model: Promise<Transcriber> | undefined;
env.allowLocalModels = false;
env.useBrowserCache = typeof caches !== 'undefined';
env.backends.onnx.wasm.numThreads = 1;

function loadModel() {
  return pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: progress => {
      if (progress.status === 'progress') {
        self.postMessage({ type: 'progress', message: `Downloading speech model: ${Math.round(progress.progress)}% of ${progress.file}` });
      }
    }
  });
}

class LanguageTokenOnly extends LogitsProcessor {
  constructor(private candidates: Array<[string, number]>) { super(); }

  language = '';

  _call(_tokens: bigint[][], logits: Parameters<LogitsProcessor['_call']>[1]) {
    const values = logits.data as Float32Array;
    let bestScore = -Infinity;
    let bestToken = -1;
    for (const [language, id] of this.candidates) {
      if (values[id] > bestScore) {
        bestScore = values[id];
        bestToken = id;
        this.language = language;
      }
    }
    values.fill(-Infinity);
    if (bestToken >= 0) values[bestToken] = 0;
    return logits;
  }
}

async function detectLanguage(transcriber: Transcriber, audio: Float32Array) {
  const engine = transcriber.model as unknown as {
    generation_config: { decoder_start_token_id: number; lang_to_id: Record<string, number> };
    generate(options: Record<string, unknown>): Promise<unknown>;
  };
  const config = engine.generation_config;
  const candidates: Array<[string, number]> = Object.entries(config.lang_to_id)
    .map(([token, id]) => [token.slice(2, -2), id]);
  const detector = new LanguageTokenOnly(candidates);
  const processors = new LogitsProcessorList();
  processors.push(detector);
  const features = await transcriber.processor(audio.subarray(0, 480000));
  // The Transformers.js Whisper pipeline defaults to English without a language.
  // Decode the first language token explicitly from the audio before transcribing.
  await engine.generate({
    inputs: features.input_features,
    decoder_input_ids: [config.decoder_start_token_id],
    logits_processor: processors,
    max_new_tokens: 1,
    begin_suppress_tokens: null,
    forced_decoder_ids: null,
    return_timestamps: false
  });
  if (!COUNCIL_LANGUAGES.some(language => language.id === detector.language)) {
    throw new Error('Could not identify one of the supported languages. Select your language and try again.');
  }
  return detector.language as CouncilLanguageId;
}

self.onmessage = async ({ data }: MessageEvent<{ audio: Float32Array; language?: CouncilLanguageId }>) => {
  try {
    if (!model) model = loadModel().catch(error => { model = undefined; throw error; });
    const transcriber = await model;
    self.postMessage({ type: 'progress', message: data.language ? 'Transcribing on this device…' : 'Identifying the language on this device…' });
    const language = data.language || await detectLanguage(transcriber, data.audio);
    self.postMessage({ type: 'progress', message: 'Transcribing on this device…' });
    const reply = await transcriber(data.audio, { language, task: 'transcribe', chunk_length_s: 28, stride_length_s: 4 });
    const text = (Array.isArray(reply) ? reply[0]?.text : reply.text)?.trim();
    if (!text) throw new Error('No words were detected. Try again with a clear recording.');
    self.postMessage({ type: 'result', text, language });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Local transcription failed.' });
  }
};
