import "server-only";
import { runAnalyticsReport } from "@/lib/google/analytics";

/**
 * Visits that came from AI assistants (people clicking a link to the site inside ChatGPT, Perplexity, Copilot, Gemini
 * or Claude), next to Google and Bing search for scale. Read from GA4's session source, which these assistants set
 * (ChatGPT also adds utm_source=chatgpt.com to its links).
 */
export const AI_SOURCES = [
  { key: "chatgpt", label: "ChatGPT", match: /(^|\.)chatgpt\.com$|chat\.openai\.com|^openai$|^chatgpt$/ },
  { key: "perplexity", label: "Perplexity", match: /perplexity/ },
  { key: "copilot", label: "Microsoft Copilot", match: /copilot|edgeservices\.bing\.com|bing\.com\/chat/ },
  { key: "gemini", label: "Google Gemini", match: /gemini\.google\.com|bard\.google\.com|^gemini$/ },
  { key: "claude", label: "Claude", match: /(^|\.)claude\.ai$|^claude$|anthropic/ },
  { key: "other-ai", label: "Other AI assistants", match: /deepseek|grok\.com|(^|\.)x\.ai$|meta\.ai|(^|\.)you\.com$|phind|chat\.mistral\.ai|poe\.com/ },
] as const;

export type ReferralRow = { key: string; label: string; ai: boolean; sessions: number; users: number; enquiries: number; sources: string[] };

export async function aiReferrals(days = 28) {
  const { rows } = await runAnalyticsReport({ days, dimensions: ["sessionSource", "sessionMedium"], metrics: ["sessions", "totalUsers", "keyEvents"], orderBy: "sessions", limit: 500 });
  const groups = new Map<string, ReferralRow>();
  const blank = (key: string, label: string, ai: boolean): ReferralRow => ({ key, label, ai, sessions: 0, users: 0, enquiries: 0, sources: [] });
  for (const s of AI_SOURCES) groups.set(s.key, blank(s.key, s.label, true));
  groups.set("google", blank("google", "Google search", false));
  groups.set("bing", blank("bing", "Bing search", false));

  for (const { dims, values } of rows) {
    const source = (dims[0] || "").toLowerCase();
    const medium = (dims[1] || "").toLowerCase();
    const ai = AI_SOURCES.find((s) => s.match.test(source));
    const key = ai ? ai.key : medium === "organic" && source === "google" ? "google" : medium === "organic" && source === "bing" ? "bing" : null;
    if (!key) continue;
    const g = groups.get(key)!;
    g.sessions += values[0] ?? 0;
    g.users += values[1] ?? 0;
    g.enquiries += values[2] ?? 0;
    if (!g.sources.includes(source)) g.sources.push(source);
  }
  const all = [...groups.values()];
  const assistants = all.filter((g) => g.ai);
  return {
    days,
    assistants,
    search: all.filter((g) => !g.ai),
    totalAi: assistants.reduce((n, g) => n + g.sessions, 0),
    totalAiEnquiries: assistants.reduce((n, g) => n + g.enquiries, 0),
  };
}
