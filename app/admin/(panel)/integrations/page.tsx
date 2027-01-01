import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth/admin";
import { can, canEditIntegration } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";
import { indexNowKey } from "@/lib/indexnow";
import { integrationFields } from "@/lib/integrations/secrets";
import { bucketReady } from "@/lib/mediaServer";
import { CHANNEL_INFO, type Channel } from "@/lib/social/channels";
import { INTEGRATIONS_VISIBLE_TO } from "../nav";
import IntegrationsApp, { type IntegrationsData } from "./IntegrationsApp";

export const metadata = { title: "Integrations" };

/** Every connection the workspace relies on, with its status, in one place. */
export default async function IntegrationsPage() {
  const staff = await requireAdmin(INTEGRATIONS_VISIBLE_TO);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const pool = getPool();
  const [google, whatsapp, email, mailboxes, social] = await Promise.all([
    getGoogleSettings().then(toStatus).catch(() => null),
    integrationFields("whatsapp"),
    integrationFields("email"),
    pool?.query<{ email: string }>("SELECT email FROM mail_accounts ORDER BY email").then((r) => r.rows.map((x) => x.email)).catch(() => [] as string[]),
    pool?.query<{ channel: string }>("SELECT channel FROM social_connections ORDER BY channel").then((r) => r.rows).catch(() => [] as { channel: string }[]),
  ]);
  const data: IntegrationsData = {
    google: {
      account: google?.oauthAccountEmail || google?.serviceAccountEmail || null,
      ready: google?.ready ?? { account: false, searchConsole: false, analytics: false, ads: false },
    },
    whatsapp,
    email,
    mailboxes: mailboxes ?? [],
    social: (social ?? []).map((row) => CHANNEL_INFO[row.channel as Channel]?.label ?? row.channel),
    indexNow: Boolean(indexNowKey()),
    mediaCdn: bucketReady(),
    webhookUrl: `${origin}/api/whatsapp/webhook`,
    can: {
      googleView: can(staff, ["search", "ads"]),
      googleManage: can(staff, ["search:manage", "ads:manage"]),
      whatsapp: canEditIntegration(staff, "whatsapp"),
      email: canEditIntegration(staff, "email"),
      mail: can(staff, "mail"),
      posts: can(staff, "posts"),
      search: can(staff, "search"),
      library: can(staff, "library"),
    },
  };
  return <IntegrationsApp data={data} />;
}
