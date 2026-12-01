import "server-only";

/**
 * Work that runs on a schedule. A GitHub Actions workflow
 * (.github/workflows/scheduled-jobs.yml) calls /api/cron/run every 30 minutes;
 * there is no Vercel schedule. Each job must be safe to run every half hour:
 * it decides for itself whether anything is due (a daily job claims its day).
 *
 * To add a job, append one line. Import inside `run` so a job's dependencies
 * load only when it runs.
 */
export interface CronJob {
  name: string;
  run: (now: Date) => Promise<Record<string, unknown>>;
}

export const CRON_JOBS: CronJob[] = [
  { name: "publish-posts", run: async () => (await import("@/lib/social/publish")).publishDue() },
  // Once a day: sends on the first run at or after 07:00 Nairobi, then does nothing until the next day.
  { name: "todo-reminders", run: async (now) => (await import("@/lib/todos")).sendDueReminders(now) },
];
