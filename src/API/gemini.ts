import { HttpStatus, sleep } from '@gtp/shared';
import { GoogleAuth } from 'google-auth-library';
import {
  GEMINI_ENDPOINT,
  GEMINI_OUTPUT_TOKENS_LIMIT,
  GEMINI_RETRIES,
  GEMINI_RETRY_TEMPERATURE,
  GEMINI_RETRY_WAIT_MS,
  GEMINI_SCOPE,
  GEMINI_TEMPERATURE,
  GEMINI_THINKING_LEVEL,
  GEMINI_THINKING_TOKENS,
} from '@/constants';
import { isJsonReply } from '@/functions/utils';
import { assertUsageFor, recordGeminiUsage } from '@/services/usage/gemini-usage';
import type { GeminiRequest, GeminiResponse } from '@/types';

// Application Default Credentials: the service account when deployed, `gcloud auth application-default login` locally
const auth = new GoogleAuth({ scopes: GEMINI_SCOPE });

const isRetryable = (status: number): boolean =>
  status === HttpStatus.TooManyRequests || status >= HttpStatus.ServerError;

export class Gemini {
  async chat(request: GeminiRequest, attempt = 0): Promise<string> {
    if (!attempt) await assertUsageFor(request.feature);
    const maxOutputTokens = Math.min(request.max_tokens + GEMINI_THINKING_TOKENS, GEMINI_OUTPUT_TOKENS_LIMIT);
    const response = await fetch(`${GEMINI_ENDPOINT}/${request.model}:generateContent`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await auth.getAccessToken()}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: request.system }] },
        contents: [
          {
            role: 'user',
            parts: [{ text: request.content }, ...(request.files ?? []).map((file) => ({ inlineData: file }))],
          },
        ],
        generationConfig: {
          maxOutputTokens,
          temperature: request.temperature ?? GEMINI_TEMPERATURE,
          responseMimeType: request.json ? 'application/json' : undefined,
          responseSchema: request.schema,
          thinkingConfig: { thinkingLevel: GEMINI_THINKING_LEVEL },
        },
      }),
    });

    if (!response.ok) {
      if (isRetryable(response.status) && attempt < GEMINI_RETRIES) {
        await sleep(GEMINI_RETRY_WAIT_MS * (attempt + 1));
        return this.chat(request, attempt + 1);
      }
      throw new Error(`Gemini request failed (${response.status}): ${await response.text()}`);
    }

    const data = (await response.json()) as GeminiResponse;
    await recordGeminiUsage(request, data.usageMetadata);
    const finishReason = data.candidates?.[0]?.finishReason;
    // A cut-off or blocked JSON reply never parses; say why instead of failing later on a broken parse.
    if (request.json && finishReason && finishReason !== 'STOP') {
      const { candidatesTokenCount = 0, thoughtsTokenCount = 0 } = data.usageMetadata ?? {};
      const used = candidatesTokenCount + thoughtsTokenCount;
      throw new Error(`Gemini ${request.feature} stopped: ${finishReason} (${used}/${maxOutputTokens} tokens)`);
    }
    const content = (data.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('');

    // JSON mode can return an empty or broken body; retry instead of failing the JSON parse downstream
    if (request.json && !isJsonReply(content) && attempt < GEMINI_RETRIES) {
      await sleep(GEMINI_RETRY_WAIT_MS * (attempt + 1));
      const temperature = Math.max(request.temperature ?? GEMINI_TEMPERATURE, GEMINI_RETRY_TEMPERATURE);
      return this.chat({ ...request, temperature }, attempt + 1);
    }
    return content;
  }
}
