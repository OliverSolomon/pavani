"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiBell, PiBellSlash, PiDeviceMobile, PiEnvelopeSimple, PiSquaresFour } from "react-icons/pi";
import { disablePush, enablePush, pushState } from "./push";

type Channel = "app" | "push" | "email";
type Kinds = Record<string, { label: string; summary: string; permission: string | null }>;
export interface Prefs {
  enabled?: boolean;
  asked?: boolean;
  channels?: Record<string, Partial<Record<Channel, boolean>>>;
}

const CHANNELS: { id: Channel; label: string; Icon: typeof PiBell }[] = [
  { id: "app", label: "In app", Icon: PiSquaresFour },
  { id: "push", label: "Phone", Icon: PiDeviceMobile },
  { id: "email", label: "Email", Icon: PiEnvelopeSimple },
];

export async function savePrefs(prefs: Prefs) {
  const response = await fetch("/api/admin/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "prefs", prefs }) });
  if (!response.ok) throw new Error("Your choices could not be saved.");
}

/** "Do you want notifications?", then which ones and where. */
export default function NotificationSettings({ kinds, defaults, initial, permissions, compact = false, onSaved }: {
  kinds: Kinds;
  defaults: Record<string, Record<Channel, boolean>>;
  initial: Prefs;
  /** The modules this person can use, so only relevant kinds show. */
  permissions: string[];
  compact?: boolean;
  onSaved?: (prefs: Prefs) => void;
}) {
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [push, setPush] = useState<"unsupported" | "denied" | "on" | "off" | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const enabled = prefs.enabled !== false;
  const visibleKinds = Object.entries(kinds).filter(([, kind]) => !kind.permission || permissions.includes(kind.permission));

  useEffect(() => { pushState().then(setPush).catch(() => setPush("unsupported")); }, []);

  const value = (kind: string, channel: Channel) => prefs.channels?.[kind]?.[channel] ?? defaults[kind]?.[channel] ?? false;

  async function persist(next: Prefs, quiet = false) {
    setPrefs(next);
    try {
      await savePrefs(next);
      onSaved?.(next);
      if (!quiet) toast.success("Notification settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    }
  }

  function toggle(kind: string, channel: Channel) {
    const current = { app: value(kind, "app"), push: value(kind, "push"), email: value(kind, "email") };
    void persist({ ...prefs, channels: { ...prefs.channels, [kind]: { ...current, [channel]: !current[channel] } } }, true);
  }

  async function setEnabled(on: boolean) {
    setBusy(true);
    try {
      if (on && push === "off") {
        await enablePush();
        setPush("on");
      }
      if (!on && push === "on") {
        await disablePush();
        setPush("off");
      }
      await persist({ ...prefs, enabled: on });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
      await persist({ ...prefs, enabled: on }, true);
    } finally {
      setBusy(false);
    }
  }

  async function togglePushDevice() {
    setBusy(true);
    try {
      if (push === "on") { await disablePush(); setPush("off"); toast.success("This device will not get phone notifications"); }
      else { await enablePush(); setPush("on"); toast.success("This device will get notifications"); }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Receive notifications">
        {[true, false].map((on) => (
          <button key={String(on)} type="button" role="radio" aria-checked={enabled === on} disabled={busy} onClick={() => void setEnabled(on)} className={`press flex min-h-16 items-center gap-3 border px-4 text-left transition-colors ${enabled === on ? "border-[#a8323c] bg-[#82000d]/20" : "border-white/12 text-white/60 hover:border-white/25"}`}>
            {on ? <PiBell size={22} aria-hidden="true" className="shrink-0 text-[#cea8aa]" /> : <PiBellSlash size={22} aria-hidden="true" className="shrink-0 text-white/50" />}
            <span>
              <span className="block text-sm font-medium">{on ? "Yes, keep me posted" : "Only in the app"}</span>
              <span className="block text-xs text-white/45">{on ? "Leads, to-dos and shares reach you." : "No phone or email alerts."}</span>
            </span>
          </button>
        ))}
      </div>

      {enabled && (
        <>
          <div className="flex flex-wrap items-center gap-3 border border-white/10 bg-white/[0.02] p-3">
            <PiDeviceMobile size={20} aria-hidden="true" className="shrink-0 text-white/60" />
            <p className="min-w-0 flex-1 text-sm">
              {push === "on" && "This device gets phone notifications."}
              {push === "off" && "This device does not get phone notifications yet."}
              {push === "denied" && "Notifications are blocked for this site. Allow them in your browser's site settings."}
              {push === "unsupported" && "This browser cannot show notifications. On iPhone, add Pavani to your home screen first."}
              {push === "loading" && "Checking this device…"}
            </p>
            {(push === "on" || push === "off") && (
              <button type="button" disabled={busy} onClick={() => void togglePushDevice()} className={`press min-h-10 border px-3 text-[10px] font-bold uppercase tracking-[0.14em] ${push === "on" ? "border-white/20" : "border-[#a8323c] bg-[#82000d] text-[#faf8f4]"}`}>
                {push === "on" ? "Turn off here" : "Turn on here"}
              </button>
            )}
          </div>

          <div className={compact ? "max-h-[40dvh] overflow-y-auto overscroll-contain" : ""}>
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-[#251e1a]">
                <tr>
                  <th scope="col" className="py-2 pr-2 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">What</th>
                  {CHANNELS.map(({ id, label, Icon }) => (
                    <th key={id} scope="col" className="w-16 py-2 text-center text-[10px] font-bold uppercase tracking-[0.1em] text-white/45 sm:w-20">
                      <Icon size={15} aria-hidden="true" className="mx-auto mb-0.5" />{label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {visibleKinds.map(([id, kind]) => (
                  <tr key={id}>
                    <th scope="row" className="py-2.5 pr-2 font-normal">
                      <span className="block text-sm">{kind.label}</span>
                      {!compact && <span className="block text-xs text-white/40">{kind.summary}</span>}
                    </th>
                    {CHANNELS.map(({ id: channel, label }) => {
                      const on = value(id, channel);
                      return (
                        <td key={channel} className="text-center">
                          <button type="button" role="switch" aria-checked={on} aria-label={`${kind.label} by ${label}`} onClick={() => toggle(id, channel)} className={`relative inline-flex h-6 w-10 items-center rounded-full transition-colors duration-200 ${on ? "bg-[#82000d]" : "bg-white/15"}`}>
                            <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 [transition-timing-function:var(--ease-out-strong)] ${on ? "translate-x-5" : "translate-x-1"}`} />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
