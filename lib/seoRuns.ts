import "server-only";
import { nairobiClock } from "@/lib/cronJobs";
import { getPool } from "@/lib/db";
import { dailySeoHealth } from "@/lib/seoHealthJob";

/**
 * The crawl check history for Search → Crawl health, read from daily_job_runs (migration 0011), where the scheduled
 * job already keeps each day's report.
 *
 * "Run check now" runs the same check (dailySeoHealth, with the same alerts) and records it in the same table under its
 * own job name, SEO_HEALTH_MANUAL, one row per Nairobi day holding that day's latest manual run. It never touches the
 * scheduled job's row: the daily run claims (seo-health, day) before it starts, so a manual run recorded under that key
 * would make the 08:00 run skip itself as "already ran today".
 */
export const SEO_HEALTH_JOB = "seo-health";
export const SEO_HEALTH_MANUAL = "seo-health:manual";

export type SeoHealthResult = Awaited<ReturnType<typeof dailySeoHealth>> & { by?: string };

export interface SeoRun {
  job: string;
  day: string;
  ranAt: string;
  /** Null while the scheduled run is still going (or if it stopped before it could record a result). */
  result: SeoHealthResult | null;
}

export async function runSeoHealthNow(actor: string) {
  const result: SeoHealthResult = { ...(await dailySeoHealth(actor)), by: actor };
  const { day } = nairobiClock(new Date());
  await getPool()
    ?.query(
      `INSERT INTO daily_job_runs (job, day, ran_at, result) VALUES ($1, $2, now(), $3)
       ON CONFLICT (job, day) DO UPDATE SET ran_at = now(), result = EXCLUDED.result`,
      [SEO_HEALTH_MANUAL, day, JSON.stringify(result)]
    )
    .catch((error) => console.error("Could not keep the crawl check result:", error));
  return result;
}

export async function recentSeoRuns(limit = 30): Promise<SeoRun[]> {
  try {
    const result = await getPool()?.query<{ job: string; day: string; ran_at: string; result: SeoHealthResult | null }>(
      `SELECT job, to_char(day, 'YYYY-MM-DD') AS day, ran_at, result FROM daily_job_runs
        WHERE job IN ($1, $2) ORDER BY ran_at DESC LIMIT $3`,
      [SEO_HEALTH_JOB, SEO_HEALTH_MANUAL, limit]
    );
    return (result?.rows ?? []).map((row) => ({ job: row.job, day: row.day, ranAt: new Date(row.ran_at).toISOString(), result: row.result }));
  } catch (error) {
    console.error("Crawl check history could not be read:", error);
    return [];
  }
}
