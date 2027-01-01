import { buildLlmsTxt, llmsResponse } from "@/lib/llms";

/**
 * /llms.txt — the llmstxt.org index that gives ChatGPT, Claude, Perplexity and Gemini a clean, link-rich map of the
 * site so they can describe and cite Pavani accurately. Built from live Sanity content (lib/llms.ts).
 */
export const revalidate = 3600;

export async function GET() {
  return llmsResponse(await buildLlmsTxt());
}
