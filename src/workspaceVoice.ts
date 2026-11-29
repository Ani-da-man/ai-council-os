export const checkInFields = {
  topPriority: 'Current priority',
  criticalBottleneck: 'Bottleneck',
  nextMilestone: 'Next milestone'
} as const;

export type CheckInField = keyof typeof checkInFields;
export const checkInKeys = Object.keys(checkInFields) as CheckInField[];

export interface CheckInDraft extends Record<CheckInField, string> {
  summary: string;
  question: string;
}

export interface SavedCheckIn {
  id: string;
  venture: string;
  timestamp: string;
  summary: string;
  updates: Partial<Record<CheckInField, string>>;
}

export interface CouncilBrief {
  agreement: string;
  disagreement: string;
  nextStep: string;
  reasoning: string;
}

export function readVoiceStorage<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}

export async function generateVoiceDraft<T extends object>(
  key: string, preferred: string, prompt: string, fallback: T, signal: AbortSignal
): Promise<T> {
  if (!key.trim()) return fallback;
  const allowed = ['gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash'];
  const models = Array.from(new Set([preferred, ...allowed])).filter(model => allowed.includes(model));
  const fields = Object.keys(fallback);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(18000)]);
  for (const model of models) {
    if (deadline.aborted) return fallback;
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.trim() },
        signal: deadline,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: Object.fromEntries(fields.map(field => [field, { type: 'STRING' }])),
              required: fields
            }
          }
        })
      });
      if (!response.ok) continue;
      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts
        ?.filter((part: { thought?: boolean }) => !part.thought)
        .map((part: { text?: string }) => part.text || '').join('');
      const result = JSON.parse(text || '{}');
      if (fields.every(field => typeof result[field] === 'string')) {
        return Object.fromEntries(fields.map(field => [field, result[field].trim()])) as T;
      }
    } catch {
      // Try another configured Gemini model. The app can still show a reviewable draft.
    }
  }
  return fallback;
}
