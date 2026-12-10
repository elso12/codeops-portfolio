import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AiProductInput {
  name: string;
  sku: string;
  categoryName: string;
  priceMinor: number;
  existingDescription: string;
}

export interface AiGenerationResult {
  text: string;
  source: 'llm' | 'fallback';
  fallbackReason?: string;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly config: ConfigService) {}

  private formatEtb(priceMinor: number): string {
    const birr = Math.floor(priceMinor / 100);
    const santim = String(priceMinor % 100).padStart(2, '0');
    return `${birr}.${santim} ETB`;
  }

  private buildFallbackDescription(input: AiProductInput): string {
    return `${input.name} (${input.categoryName}) — ${input.existingDescription} Priced at ${this.formatEtb(input.priceMinor)} (SKU: ${input.sku}). Available for fast delivery across Addis Ababa and nationwide.`;
  }

  private buildFallbackSummary(input: AiProductInput): string {
    return `${input.name} in ${input.categoryName} (${this.formatEtb(input.priceMinor)}): ${input.existingDescription}`;
  }

  private async callLlmWithTimeout(
    prompt: string,
  ): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
    const apiUrl = this.config.get<string>('AI_API_URL') ?? '';
    const apiKey = this.config.get<string>('AI_API_KEY') ?? '';
    const model = this.config.get<string>('AI_MODEL') ?? 'gemini-2.5-flash';
    const timeoutMs = this.config.get<number>('AI_TIMEOUT_MS') ?? 5000;

    if (!apiUrl || !apiKey) {
      return { ok: false, reason: 'AI provider not configured' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'You are an e-commerce copywriter for Sheger E-commerce in Ethiopia. Write concise, accurate product copy without inventing specs.',
            },
            { role: 'user', content: prompt },
          ],
          max_tokens: 220,
          temperature: 0.4,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        return {
          ok: false,
          reason: `Upstream AI returned HTTP ${response.status}`,
        };
      }

      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        outputText?: string;
      };
      const text =
        json.choices?.[0]?.message?.content?.trim() ??
        json.outputText?.trim() ??
        '';

      if (!text) {
        return { ok: false, reason: 'Upstream AI returned empty response' };
      }

      return { ok: true, text };
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      const reason = isAbort
        ? `AI request timed out after ${timeoutMs}ms`
        : `AI request failed: ${error instanceof Error ? error.message : String(error)}`;
      this.logger.warn(reason);
      return { ok: false, reason };
    } finally {
      clearTimeout(timer);
    }
  }

  async generateDescription(
    input: AiProductInput,
  ): Promise<AiGenerationResult> {
    const prompt = `Write a compelling 2-3 sentence product description for "${input.name}" in category "${input.categoryName}" priced at ${this.formatEtb(input.priceMinor)}. Base facts: ${input.existingDescription}`;
    const result = await this.callLlmWithTimeout(prompt);
    if (result.ok) {
      return { text: result.text, source: 'llm' };
    }
    return {
      text: this.buildFallbackDescription(input),
      source: 'fallback',
      fallbackReason: result.reason,
    };
  }

  async generateSummary(input: AiProductInput): Promise<AiGenerationResult> {
    const prompt = `Summarize this product in 1-2 short shopper-friendly sentences: "${input.name}" (${input.categoryName}, ${this.formatEtb(input.priceMinor)}). Details: ${input.existingDescription}`;
    const result = await this.callLlmWithTimeout(prompt);
    if (result.ok) {
      return { text: result.text, source: 'llm' };
    }
    return {
      text: this.buildFallbackSummary(input),
      source: 'fallback',
      fallbackReason: result.reason,
    };
  }
}
