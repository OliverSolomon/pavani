import "server-only";
import { SITE_URL } from "@/lib/seo";
import { notifyPermission } from "@/lib/notify";
import { runSeoHealth } from "@/lib/seoHealth";

/**
 * The daily crawl health check against the live site (lib/seoHealth.ts), run by the scheduled job in lib/cronJobs.ts.
 * When anything fails, everyone who manages website content is told, with the specific findings and a link to
 * Search → Crawl health. "Run check now" on that page runs this same function (lib/seoRuns.ts), passing who ran it.
 * A failing check is reported here, not thrown: the job itself worked.
 */
export async function dailySeoHealth(actor?: string) {
  const report = await runSeoHealth(SITE_URL);
  if (!report.ok) {
    console.warn("[seo-health] problems found:", report.findings);
    const shown = report.findings.slice(0, 6);
    const more = report.findings.length - shown.length;
    await notifyPermission("content", {
      kind: "seo.alert",
      title: "Search crawl problem",
      body: [`${report.findings.length} problem(s) on ${report.base}:`, ...shown, ...(more > 0 ? [`…and ${more} more`] : [])].join("\n"),
      link: "/admin/search?tab=health",
      actor: actor ?? null,
      meta: { id: `seo-health:${report.at.slice(0, 10)}`, findings: report.findings },
    });
  }
  return { healthy: report.ok, pagesChecked: report.pagesChecked, findings: report.findings, checks: report.checks.map(({ name, ok }) => ({ name, ok })) };
}
