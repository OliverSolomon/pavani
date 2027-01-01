"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { IconType } from "react-icons";
import {
  PiArrowRight,
  PiCheckCircle,
  PiCircleDashed,
  PiCloud,
  PiCopy,
  PiEnvelopeSimple,
  PiGoogleLogo,
  PiLightning,
  PiPaperPlaneTilt,
  PiShareNetwork,
  PiShieldCheck,
  PiWarningCircle,
  PiWhatsappLogo,
} from "react-icons/pi";
import type { IntegrationField } from "@/lib/integrations/secrets";
import { FIELD, PRIMARY, SECONDARY } from "@/components/admin/google/ui";

export type IntegrationsData = {
  google: { account: string | null; ready: { account: boolean; searchConsole: boolean; analytics: boolean; ads: boolean } };
  whatsapp: IntegrationField[];
  email: IntegrationField[];
  mailboxes: string[];
  social: string[];
  indexNow: boolean;
  mediaCdn: boolean;
  webhookUrl: string;
  can: { googleView: boolean; googleManage: boolean; whatsapp: boolean; email: boolean; mail: boolean; posts: boolean; search: boolean; library: boolean };
};

type State = "ok" | "partial" | "off";

const STATE_STYLE: Record<State, { text: string; icon: IconType; badge: string }> = {
  ok: { text: "text-[#9fd8b0]", icon: PiCheckCircle, badge: "bg-[#2f6b45]/30 text-[#9fd8b0]" },
  partial: { text: "text-[#e8d29a]", icon: PiWarningCircle, badge: "bg-[#d1b97e]/15 text-[#e8d29a]" },
  off: { text: "text-white/65", icon: PiCircleDashed, badge: "bg-white/[0.06] text-white/75" },
};

function Card({ icon: Icon, title, summary, state, status, action, children }: { icon: IconType; title: string; summary: string; state: State; status: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode }) {
  const style = STATE_STYLE[state];
  const StateIcon = style.icon;
  return (
    <section className="flex flex-col border border-white/10 bg-[#251e1a] p-5">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${style.badge}`}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base">{title}</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-white/65">{summary}</p>
          <p className={`mt-2 flex items-start gap-1.5 text-sm ${style.text}`}>
            <StateIcon size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">{status}</span>
          </p>
        </div>
      </div>
      {children}
      {action && <div className="mt-4 flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}

function Go({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={SECONDARY}>
      {children} <PiArrowRight size={14} aria-hidden="true" />
    </Link>
  );
}

const valuesOf = (fields: IntegrationField[]) => Object.fromEntries(fields.map((field) => [field.name, field.secret ? "" : field.value ?? ""]));

/** Edits one group of keys (WhatsApp or email). Secrets are write-only: the form shows whether they are set, never them. */
function KeysForm({ group, fields, onSaved, canEdit, extra }: { group: "whatsapp" | "email"; fields: IntegrationField[]; onSaved: (fields: IntegrationField[]) => void; canEdit: boolean; extra?: React.ReactNode }) {
  const [values, setValues] = useState<Record<string, string>>(valuesOf(fields));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      // An empty secret box means "keep the saved value"; an emptied plain box clears it.
      const changed = Object.fromEntries(Object.entries(values).filter(([name, value]) => !(fields.find((field) => field.name === name)?.secret && value === "")));
      const res = await fetch("/api/admin/integrations", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ group, values: changed }) });
      const data = (await res.json().catch(() => ({}))) as { fields?: IntegrationField[]; error?: string };
      if (!res.ok || !data.fields) throw new Error(data.error || "Not saved.");
      onSaved(data.fields);
      setValues(valuesOf(data.fields));
      toast.success("Saved");
      setOpen(false);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <button type="button" className="min-h-10 text-sm font-medium text-[#e8b4b7] underline-offset-4 hover:underline" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Hide settings" : canEdit ? "Settings" : "Details"}
      </button>
      {open && (
        <div className="mt-2 grid gap-4">
          {extra}
          {fields.map((field) => (
            <label key={field.name} className="grid gap-1.5">
              <span className="text-sm font-medium text-white/85">
                {field.label}
                {field.set && field.secret && <span className="ml-2 text-xs font-normal text-[#9fd8b0]">Saved{field.source === "environment" ? " in the hosting settings" : ""}</span>}
                {field.set && !field.secret && field.source === "environment" && <span className="ml-2 text-xs font-normal text-white/60">From the hosting settings</span>}
              </span>
              <input
                className={FIELD}
                type={field.secret ? "password" : "text"}
                autoComplete="off"
                spellCheck={false}
                disabled={!canEdit}
                value={values[field.name] ?? ""}
                placeholder={field.secret && field.set ? "Leave empty to keep" : ""}
                onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
              />
              <span className="text-xs text-white/60">{field.hint}</span>
            </label>
          ))}
          {canEdit ? (
            <div className="flex gap-2">
              <button type="button" className={PRIMARY} disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Save"}
              </button>
              <button type="button" className={SECONDARY} onClick={() => { setValues(valuesOf(fields)); setOpen(false); }}>
                Cancel
              </button>
            </div>
          ) : (
            <p className="text-sm text-white/65">{group === "whatsapp" ? "Changing these needs an admin with WhatsApp access." : "Changing these needs an admin or super admin."}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function IntegrationsApp({ data }: { data: IntegrationsData }) {
  const [whatsapp, setWhatsapp] = useState(data.whatsapp);
  const [email, setEmail] = useState(data.email);
  const g = data.google.ready;
  const googleParts = [g.searchConsole && "Search Console", g.analytics && "Analytics", g.ads && "Google Ads"].filter(Boolean) as string[];
  const waSet = whatsapp.filter((field) => field.set).length;
  const emailToken = email.find((field) => field.name === "MAILTRAP_API_KEY")?.set;
  const sender = email.find((field) => field.name === "MAIL_FROM")?.value;

  return (
    <div className="max-w-5xl pb-16">
      <h1 className="text-3xl">Integrations</h1>
      <p className="mt-1 max-w-2xl text-sm text-white/65">Everything the workspace connects to, in one place. Green means it is working; open a card to set it up or change the account it uses.</p>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card
          icon={PiGoogleLogo}
          title="Google"
          summary="Search Console, Analytics and Google Ads, through one Google account you can switch at any time."
          state={data.google.account && googleParts.length === 3 ? "ok" : data.google.account ? "partial" : "off"}
          status={data.google.account ? `${data.google.account}${googleParts.length ? ` · ${googleParts.join(", ")}` : " · choose the properties to use"}` : "Not connected"}
          action={data.can.googleView && <Go href="/admin/google">{data.can.googleManage ? "Set up Google" : "View"}</Go>}
        />

        <Card
          icon={PiWhatsappLogo}
          title="WhatsApp Business"
          summary="Replies to leads from the workspace, and new WhatsApp messages arriving as leads."
          state={waSet === whatsapp.length ? "ok" : waSet ? "partial" : "off"}
          status={waSet === whatsapp.length ? "Connected" : `${waSet} of ${whatsapp.length} settings in place`}
        >
          <KeysForm
            group="whatsapp"
            fields={whatsapp}
            onSaved={setWhatsapp}
            canEdit={data.can.whatsapp}
            extra={
              <div className="grid gap-1.5">
                <span className="text-sm font-medium text-white/85">Webhook address for Meta</span>
                <div className="flex gap-2">
                  <code className={`${FIELD} flex items-center truncate font-mono text-sm`}>{data.webhookUrl}</code>
                  <button type="button" className={SECONDARY} aria-label="Copy webhook address" onClick={() => void navigator.clipboard.writeText(data.webhookUrl).then(() => toast.success("Copied"), () => toast.error("Copy is blocked here"))}>
                    <PiCopy size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            }
          />
        </Card>

        <Card
          icon={PiPaperPlaneTilt}
          title="Email sending"
          summary="Website enquiry emails, newsletter sign-ups and workspace notifications, sent through Mailtrap."
          state={emailToken && sender ? "ok" : emailToken || email.some((field) => field.set) ? "partial" : "off"}
          status={emailToken ? (sender ? `Sending from ${sender}` : "Sending from Mailtrap's demo address until a sender is set") : "Not sending yet"}
        >
          <KeysForm group="email" fields={email} onSaved={setEmail} canEdit={data.can.email} />
        </Card>

        <Card
          icon={PiEnvelopeSimple}
          title="Mailboxes"
          summary="Shared inboxes (Gmail, Outlook or any IMAP) read and answered in Mail."
          state={data.mailboxes.length ? "ok" : "off"}
          status={data.mailboxes.length ? data.mailboxes.join(", ") : "No mailbox connected"}
          action={data.can.mail && <Go href="/admin/mail">Manage mailboxes</Go>}
        />

        <Card
          icon={PiShareNetwork}
          title="Social accounts"
          summary="Instagram, Facebook, LinkedIn, X and TikTok, for publishing and scheduling from Posts."
          state={data.social.length ? "ok" : "off"}
          status={data.social.length ? data.social.join(", ") : "None connected"}
          action={data.can.posts && <Go href="/admin/posts">Manage accounts</Go>}
        />

        <Card
          icon={PiLightning}
          title="Instant indexing (IndexNow)"
          summary="Tells Bing, which also feeds ChatGPT search and Copilot, the moment a listing or insight is published."
          state={data.indexNow ? "ok" : "off"}
          status={data.indexNow ? "On: every publish is sent automatically" : "Off: needs INDEXNOW_KEY in the hosting settings"}
          action={data.can.search && <Go href="/admin/search?tab=indexing">See indexing</Go>}
        />

        <Card
          icon={PiCloud}
          title="Media delivery (Cloudflare)"
          summary="Stores uploads and serves photos and videos quickly from servers near each visitor."
          state={data.mediaCdn ? "ok" : "off"}
          status={data.mediaCdn ? "On" : "Off: needs the media CDN address and upload secret in the hosting settings"}
          action={data.can.library && <Go href="/admin/library">Open Library</Go>}
        />
      </div>

      <p className="mt-6 flex items-start gap-2 text-sm text-white/65">
        <PiShieldCheck size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        Keys saved here are encrypted and never shown again. Connections that send on the business&rsquo;s behalf can only be changed by admins.
      </p>
    </div>
  );
}
