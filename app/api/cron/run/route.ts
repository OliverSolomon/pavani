import { timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { CRON_JOBS } from "@/lib/cronJobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
const REPOSITORY = "OliverSolomon/pavani";
const AUDIENCE = "pavani-scheduled-jobs";
const WORKFLOW = `${REPOSITORY}/.github/workflows/scheduled-jobs.yml@`;
const githubKeys = createRemoteJWKSet(new URL(`${GITHUB_ISSUER}/.well-known/jwks`));

/**
 * The scheduled GitHub workflow proves itself with a short-lived OIDC token
 * from GitHub, so no secret has to be stored in the repository. CRON_SECRET,
 * when set, also works, for running the jobs by hand or from an external
 * scheduler ("Authorization: Bearer <CRON_SECRET>"; add ?only=frequent to run
 * only posts and reminders).
 */
async function authorised(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const expected = Buffer.from(`Bearer ${secret}`);
    const given = Buffer.from(header);
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  if (!header.startsWith("Bearer ")) return false;
  try {
    const { payload } = await jwtVerify(header.slice(7), githubKeys, { issuer: GITHUB_ISSUER, audience: AUDIENCE });
    return (
      payload.repository === REPOSITORY &&
      payload.ref === "refs/heads/main" &&
      String(payload.workflow_ref ?? "").startsWith(WORKFLOW)
    );
  } catch {
    return false;
  }
}

async function run(request: Request) {
  if (!(await authorised(request))) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date();
  // ?only=frequent: just the light, time-sensitive jobs (posts and reminders), for a scheduler that calls more often.
  const frequentOnly = new URL(request.url).searchParams.get("only") === "frequent";
  const jobs = frequentOnly ? CRON_JOBS.filter((job) => job.frequent) : CRON_JOBS;
  // Each job in its own try/catch: one failing never stops the others.
  const results = await Promise.all(
    jobs.map(async (job) => {
      try {
        return [job.name, { ok: true, ...(await job.run(now)) }] as const;
      } catch (error) {
        console.error(`[cron] ${job.name} failed:`, error);
        return [job.name, { ok: false }] as const;
      }
    })
  );
  const ok = results.every(([, result]) => result.ok);
  return Response.json({ ok, at: now.toISOString(), jobs: Object.fromEntries(results) }, { status: ok ? 200 : 500 });
}

export const GET = run;
export const POST = run;
