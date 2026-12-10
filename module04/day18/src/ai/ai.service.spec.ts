import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';

describe('AiService', () => {
  const sampleProduct = {
    name: 'Yirgacheffe Coffee 500g',
    sku: 'SHG-COF-001',
    categoryName: 'Coffee & Spices',
    priceMinor: 85000,
    existingDescription: 'Floral and citrus Ethiopian highland coffee.',
  };

  function createService(overrides: Record<string, unknown> = {}): AiService {
    const values: Record<string, unknown> = {
      AI_API_URL: '',
      AI_API_KEY: '',
      AI_MODEL: 'gemini-2.5-flash',
      AI_TIMEOUT_MS: 50,
      ...overrides,
    };
    const config = {
      get: <T>(key: string): T | undefined => values[key] as T | undefined,
    } as unknown as ConfigService;
    return new AiService(config);
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns graceful fallback when AI provider is unconfigured', async () => {
    const service = createService();
    const res = await service.generateSummary(sampleProduct);
    expect(res.source).toBe('fallback');
    expect(res.fallbackReason).toBe('AI provider not configured');
    expect(res.text).toContain('850.00 ETB');
  });

  it('aborts via AbortController on timeout and returns fallback', async () => {
    const service = createService({
      AI_API_URL: 'https://example.invalid/v1/chat/completions',
      AI_API_KEY: 'test-key',
      AI_TIMEOUT_MS: 30,
    });

    jest.spyOn(global, 'fetch').mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    );

    const res = await service.generateDescription(sampleProduct);
    expect(res.source).toBe('fallback');
    expect(res.fallbackReason).toContain('timed out after 30ms');
    expect(res.text).toContain(sampleProduct.name);
  });

  it('returns LLM output when upstream responds 200 OK', async () => {
    const service = createService({
      AI_API_URL: 'https://example.invalid/v1/chat/completions',
      AI_API_KEY: 'test-key',
      AI_TIMEOUT_MS: 1000,
    });

    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: 'Crafted in Gedeb, Yirgacheffe.' } }],
        }),
    } as unknown as Response);

    const res = await service.generateDescription(sampleProduct);
    expect(res.source).toBe('llm');
    expect(res.text).toBe('Crafted in Gedeb, Yirgacheffe.');
  });
});
