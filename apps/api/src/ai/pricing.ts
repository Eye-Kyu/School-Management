// Anthropic list prices, USD per million tokens. Used to meter each school's
// AI spend against its monthly budget (ai-budget.service.ts), so a model
// missing from this table would be metered at zero: AiBudgetService falls
// back to the most expensive known rate instead. Update when prices or the
// models in ai.service.ts change.
//
// Cache writes (5-minute TTL) bill at 1.25x input, cache reads at 0.1x.
// Thinking tokens are billed as, and reported within, output_tokens.

type Rate = { input: number; output: number };

export const MODEL_PRICES_USD_PER_MTOK: Record<string, Rate> = {
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-haiku-4-5': { input: 1, output: 5 },
};

const FALLBACK_RATE: Rate = Object.values(MODEL_PRICES_USD_PER_MTOK)
  .reduce((max, r) => (r.output > max.output ? r : max));

export type TokenUsage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

export function costUsd(model: string, usage: TokenUsage): number {
  const rate = MODEL_PRICES_USD_PER_MTOK[model] ?? FALLBACK_RATE;
  const perToken = (usd: number) => usd / 1_000_000;
  return (
    (usage.input_tokens ?? 0) * perToken(rate.input) +
    (usage.cache_creation_input_tokens ?? 0) * perToken(rate.input * 1.25) +
    (usage.cache_read_input_tokens ?? 0) * perToken(rate.input * 0.1) +
    (usage.output_tokens ?? 0) * perToken(rate.output)
  );
}
