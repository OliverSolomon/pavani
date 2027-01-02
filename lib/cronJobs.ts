import "server-only";

/**
 * Work that runs on a schedule. A GitHub Actions workflow
 * (.github/workflows/scheduled-jobs.yml) calls /api/cron/run every 30 minutes;
 * there is no Vercel schedule. Each job must be safe to run every half hour:
 * it decides for itself whether anything is due (a daily job claims its day,
 * see `daily` below).
 *
 * /api/cron/run?only=frequent runs only the jobs marked `frequent` (posts and reminders), for an external scheduler
 * that calls more often than the workflow; the daily checks stay on the normal run.
 *
 * To add a job, append one line. Import inside `run` so a job's dependencies
 * load only when it runs.
 */
export interface CronJob {
  name: string;
  run: (now: Date) => Promise<Record<string, unknown>>;
  /** Light and time-sensitive: also run by /api/cron/run?only=frequent (for a scheduler that calls more often). */
  frequent?: boolean;
}

/** The Nairobi calendar day and hour, which is when the team's "daily" happens. */
export function nairobiClock(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((part) => [part.type, part.value])
  );
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/**
 * Runs `work` once per Nairobi day, on the first scheduled run at or after `hour`, claimed in daily_job_runs
 * (migration 0011) so overlapping or repeated runs do nothing. If `work` throws, the claim is released and the next
 * run tries again. Without a database (previews, local) it simply runs.
 */
function daily(job: string, hour: number, work: (now: Date) => Promise<Record<string, unknown>>) {
  return async (now: Date) => {
    const { day, hour: current } = nairobiClock(now);
    if (current < hour) return { skipped: `before ${String(hour).padStart(2, "0")}:00 Nairobi` };
    const pool = (await import("@/lib/db")).getPool();
    if (pool) {
      const claim = await pool.query("INSERT INTO daily_job_runs (job, day) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING day", [job, day]);
      if (!claim.rowCount) return { skipped: "already ran today" };
    }
    try {
      const result = await work(now);
      await pool?.query("UPDATE daily_job_runs SET result = $3 WHERE job = $1 AND day = $2", [job, day, JSON.stringify(result)]).catch(() => {});
      return result;
    } catch (error) {
      await pool?.query("DELETE FROM daily_job_runs WHERE job = $1 AND day = $2", [job, day]).catch(() => {});
      throw error;
    }
  };
}

export const CRON_JOBS: CronJob[] = [
  { name: "publish-posts", frequent: true, run: async () => (await import("@/lib/social/publish")).publishDue() },
  // Once a day: sends on the first run at or after 07:00 Nairobi, then does nothing until the next day.
  { name: "todo-reminders", frequent: true, run: async (now) => (await import("@/lib/todos")).sendDueReminders(now) },
  // 08:00 Nairobi (05:00 UTC): checks the live sitemap, robots.txt and a sample of pages; tells the content team if crawling is broken.
  // Each day's result is shown in Search → Crawl health (lib/seoRuns.ts), next to any "Run check now" runs.
  { name: "seo-health", run: daily("seo-health", 8, async () => (await import("@/lib/seoHealthJob")).dailySeoHealth()) },
  // Re-sends to IndexNow every page that changed in the last 48 hours, in case a Sanity webhook was missed.
  { name: "indexnow-catchup", run: daily("indexnow-catchup", 8, async (now) => (await import("@/lib/indexnow")).submitRecentSitemapUrls(now)) },
  // 08:00 Nairobi: asks Google, through Search Console, to read the sitemap again. Google has no "index this page" call
  // for ordinary pages (its Indexing API is for job postings and livestreams only), so a fresh sitemap with honest
  // <lastmod> dates is how it learns what changed. The answer is shown in Search → Indexing (lib/seoRuns.ts).
  { name: "sitemap-resubmit", run: daily("sitemap-resubmit", 8, async () => (await import("@/lib/seoRuns")).resubmitSitemap()) },
  // 09:00 Nairobi, after the catch-up: listings and insights that are live but were never sent to search engines become
  // "Indexing" to-dos with quick actions, and a notification (lib/promote.ts). Deduped while a to-do is open, 25 at most.
  { name: "indexing-todos", run: daily("indexing-todos", 9, async () => (await import("@/lib/promote")).raiseIndexingTodos()) },
];
