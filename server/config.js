/* Chat settings. Change these in Vercel → Settings → Environment Variables, then redeploy.

   ANTHROPIC_API_KEY     the Claude key. Server only: never give it a VITE_ prefix.
   CHAT_MODEL            optional. Default: the cheapest current Claude model.
   CHAT_DAILY_LIMIT_USD  optional. The most one day can cost, in US dollars. Default 0.25. */

export const DEFAULT_MODEL = "claude-haiku-5-5";
export const DEFAULT_DAILY_LIMIT_USD = 0.25;

/* US dollars per million tokens (in / out), December 2026. For Haiku this is the price for
   prompts under 100,000 tokens; MAX_CONTEXT_CHARS keeps us far below that. */
const PRICES = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-6": [2, 10],
  "claude-opus-5-6": [4, 20],
};
/* A model that isn't listed is counted at a high price, so the daily limit stops early
   rather than late. Add its real price above. */
const UNKNOWN_PRICE = [10, 50];

/* The longest reply. A whole new plan takes a few thousand tokens on top of the thinking. On
   dearer models it's shorter, so one reply can't use up most of a day's limit. */
export const MAX_OUTPUT_TOKENS = 16000, MAX_OUTPUT_DEAR = 6000;
export const MAX_CONTEXT_CHARS = 60000;

export function readConfig(env) {
  const model = (env.CHAT_MODEL || "").trim() || DEFAULT_MODEL;
  const price = PRICES[model] || UNKNOWN_PRICE;
  const n = Number((env.CHAT_DAILY_LIMIT_USD || "").trim() || DEFAULT_DAILY_LIMIT_USD);
  return {
    apiKey: (env.ANTHROPIC_API_KEY || "").trim(),
    supabaseUrl: (env.VITE_SUPABASE_URL || "").trim(),
    supabaseKey: (env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim(),
    model,
    price,
    maxOutput: price[1] <= 1 ? MAX_OUTPUT_TOKENS : MAX_OUTPUT_DEAR,
    limitUsd: Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT_USD,
  };
}

/* Costs are counted in millionths of a dollar, which is also "dollars per million tokens"
   times tokens. Writing to the prompt cache costs 1.25x, reading from it 0.1x. */
export function costMicros([inPrice, outPrice], usage) {
  const input = (usage.input_tokens || 0) + 1.25 * (usage.cache_creation_input_tokens || 0) + 0.1 * (usage.cache_read_input_tokens || 0);
  return Math.ceil(input * inPrice + (usage.output_tokens || 0) * outPrice);
}
/* The most a request could cost: every 2 characters counted as a token (really about 3–4),
   any pictures at their largest, and the longest possible reply. */
export function worstCaseMicros([inPrice, outPrice], chars, maxOutput = MAX_OUTPUT_TOKENS, mediaTokens = 0) {
  return Math.ceil((chars / 2 + mediaTokens) * 1.25 * inPrice + maxOutput * outPrice);
}
