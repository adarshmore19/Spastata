import { describe, expect, it, vi } from 'vitest';
import { buildExtractionMessages } from '@/services/ai/prompts/extractionPrompt';
import { GeminiProvider } from '@/services/ai/providers/GeminiProvider';

describe('GeminiProvider', () => {
  it('sends x-goog-api-key header (never in URL), systemInstruction, and JSON mode', async () => {
    const secretKey = 'AQ.TestSecretKeyDoNotLeakInUrl';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      items: [
                        {
                          label: '5-page website',
                          quote: '5-page website',
                          candidateCategory: 'explicit',
                          category: 'deliverable',
                          reason: 'Explicit page count.',
                        },
                      ],
                      context: { projectType: 'website', summary: 'Advisory' },
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const provider = new GeminiProvider({
      apiKey: secretKey,
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      timeoutMs: 5000,
      fetchImpl: fetchMock,
    });

    const response = await provider.extractStructured({
      messages: buildExtractionMessages('Build a 5-page website.', 'website'),
    });

    expect(response.provider).toBe('gemini');
    expect(response.model).toBe('gemini-2.5-flash');
    expect(JSON.parse(response.rawText)).toHaveProperty('items');

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(calledUrl).not.toContain(secretKey);
    expect((calledInit.headers as Record<string, string>)['x-goog-api-key']).toBe(secretKey);

    const parsedBody = JSON.parse(String(calledInit.body));
    expect(parsedBody.generationConfig.responseMimeType).toBe('application/json');
    expect(parsedBody.systemInstruction.parts[0].text).toContain('untrusted data');
  });

  it('normalizes 401/403/429 errors without exposing the API key', async () => {
    const secretKey = 'AQ.TestSecretKeyDoNotLeakInError';
    const unauthorizedFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: `Bad key ${secretKey}` } }), {
        status: 403,
      }),
    );

    const provider = new GeminiProvider({
      apiKey: secretKey,
      model: 'gemini-2.5-flash',
      fetchImpl: unauthorizedFetch,
    });

    await expect(
      provider.extractStructured({
        messages: buildExtractionMessages('Build a website.', 'website'),
      }),
    ).rejects.toMatchObject({
      code: 'AUTH_ERROR',
      retryable: false,
    });

    try {
      await provider.extractStructured({
        messages: buildExtractionMessages('Build a website.', 'website'),
      });
    } catch (err) {
      expect(err instanceof Error ? err.message : '').not.toContain(secretKey);
    }
  });
});
