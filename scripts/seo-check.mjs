// Runs the daily crawl health check (lib/seoHealth.ts) against any deployment and exits 1 on a problem.
//   npm run seo:check                                  → https://www.pavanirealtyco.com
//   npm run seo:check -- https://preview.example.com   → a preview or local server
//   npm run seo:check -- https://www.pavanirealtyco.com --json
// Node runs the TypeScript file directly (type stripping, Node 22.6+), so nothing needs building.
import { runSeoHealth } from "../lib/seoHealth.ts";

const args = process.argv.slice(2);
const json = args.includes("--json");
const base = args.find((arg) => !arg.startsWith("--")) || process.env.NEXT_PUBLIC_SITE_URL || "https://www.pavanirealtyco.com";

const report = await runSeoHealth(base);

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Crawl health for ${report.base} (${report.pagesChecked} pages sampled)\n`);
  for (const check of report.checks) {
    console.log(`${check.ok ? "PASS" : "FAIL"}  ${check.name}`);
    for (const finding of check.findings) console.log(`      - ${finding}`);
    for (const warning of check.warnings ?? []) console.log(`      ~ ${warning}`);
  }
  console.log(report.ok ? "\nAll checks passed." : `\n${report.findings.length} problem(s) found.`);
}
process.exit(report.ok ? 0 : 1);
