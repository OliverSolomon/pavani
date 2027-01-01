import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/**
 * Crawlers we name so each one has a group of its own. A crawler obeys only the most specific group that matches it
 * and ignores "*" once one does, so every group repeats the same rules. Naming them is a positive signal for search and
 * AI answer engines: ChatGPT search (Bing + OAI-SearchBot), Claude (Brave + Claude-SearchBot), Perplexity, Google AI
 * Overviews, Copilot and Apple Intelligence.
 *
 * Retired tokens ("anthropic-ai", "Claude-Web") are left out: no crawler sends them any more.
 */
const NAMED_CRAWLERS = [
  // Search engines
  "Googlebot", "Bingbot",
  // OpenAI: search index, user-requested fetches, training
  "OAI-SearchBot", "ChatGPT-User", "GPTBot",
  // Anthropic: search index, user-requested fetches, training
  "Claude-SearchBot", "Claude-User", "ClaudeBot",
  // Perplexity: index and user-requested fetches
  "PerplexityBot", "Perplexity-User",
  // Google Gemini / AI Overviews, Apple search and Apple Intelligence
  "Google-Extended", "Applebot", "Applebot-Extended",
  // DuckDuckGo assistant, Meta AI, Mistral Le Chat, Common Crawl (feeds many models)
  "DuckAssistBot", "meta-externalagent", "MistralAI-User", "CCBot",
];

export default function robots(): MetadataRoute.Robots {
  // /shopping and /shop are deliberately not blocked: they answer 410 Gone (proxy.ts), and Google has to be able to
  // fetch them to see that and drop them from its queue.
  const disallow = ["/studio", "/studio/", "/api/"];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      ...NAMED_CRAWLERS.map((userAgent) => ({ userAgent, allow: "/", disallow })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
