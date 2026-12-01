"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiArrowSquareUp, PiCheckCircle, PiDesktop, PiDeviceMobile, PiDotsThreeVertical, PiPlusSquare } from "react-icons/pi";
import NotificationSettings, { type Prefs } from "./NotificationSettings";
import Sheet from "./Sheet";

type Platform = "ios-safari" | "ios-other" | "android" | "desktop";

// The install steps differ by platform, and iPhone has no install prompt to feature-detect, so
// the user agent is the only way to tell which steps to show. Nothing else branches on it.
function platform(): Platform {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
  if (ios) return /CriOS|FxiOS|EdgiOS/.test(ua) ? "ios-other" : "ios-safari";
  return /Android/.test(ua) ? "android" : "desktop";
}

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

const PRIMARY = "press inline-flex min-h-12 items-center justify-center gap-2 border border-[#a8323c] bg-[#82000d] px-5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4]";
const STEP_ICON = "flex h-9 w-9 shrink-0 items-center justify-center bg-white/[0.06] text-[#cea8aa]";

/** Install steps for this device. Used by the welcome flow and the Account page. */
export function InstallPanel({ onInstalled }: { onInstalled?: () => void }) {
  const [kind, setKind] = useState<Platform | null>(null);
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const sync = () => {
      setKind(platform());
      setReady(Boolean(window.__pavaniInstall));
      setInstalled(isStandalone());
    };
    const timer = setTimeout(sync, 0);
    window.addEventListener("pavani:installable", sync);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pavani:installable", sync);
    };
  }, []);

  async function install() {
    const prompt = window.__pavaniInstall;
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.__pavaniInstall = null;
    setReady(false);
    if (outcome === "accepted") {
      toast.success("Pavani is installed");
      setInstalled(true);
      onInstalled?.();
    }
  }

  if (!kind) return <p className="min-h-12 text-sm text-white/45">Checking this device…</p>;

  if (installed) {
    return (
      <p className="flex items-center gap-2 text-sm text-[#cea8aa]">
        <PiCheckCircle size={18} aria-hidden="true" /> Pavani is installed on this device.
      </p>
    );
  }

  if (kind === "ios-safari" || kind === "ios-other") {
    return (
      <ol className="grid gap-3 text-sm">
        <li className="flex items-center gap-3">
          <span className={STEP_ICON}><PiArrowSquareUp size={18} aria-hidden="true" /></span>
          <span>
            {kind === "ios-safari" ? (
              <>Tap <b className="font-semibold">Share</b> in Safari&apos;s toolbar.</>
            ) : (
              <>Tap <b className="font-semibold">Share</b> (in Chrome, it is in the address bar). If you don&apos;t see the next step, open this page in Safari.</>
            )}
          </span>
        </li>
        <li className="flex items-center gap-3">
          <span className={STEP_ICON}><PiPlusSquare size={18} aria-hidden="true" /></span>
          <span>Choose <b className="font-semibold">Add to Home Screen</b>, then <b className="font-semibold">Add</b>.</span>
        </li>
        <li className="flex items-center gap-3">
          <span className={STEP_ICON}><PiDeviceMobile size={18} aria-hidden="true" /></span>
          <span>Open Pavani from your home screen. Sharing to Pavani and phone notifications work from there.</span>
        </li>
      </ol>
    );
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm leading-relaxed text-white/70">
        {kind === "android"
          ? "Pavani opens like an app, shows up in your Share menu, and sends notifications."
          : "Pavani gets its own window and taskbar icon, and opens straight to your work."}
      </p>
      {ready ? (
        <button type="button" onClick={() => void install()} className={`${PRIMARY} sm:justify-self-start`}>
          {kind === "android" ? <PiDeviceMobile size={16} aria-hidden="true" /> : <PiDesktop size={16} aria-hidden="true" />} Install Pavani
        </button>
      ) : (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-white/50">
          <PiDotsThreeVertical size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {kind === "android"
            ? "Open your browser menu and choose Install app or Add to Home screen."
            : "Use the install icon at the right of the address bar, or Install Pavani Workspace in the browser menu."}
        </p>
      )}
    </div>
  );
}

/**
 * Runs once per person after their first sign-in: offer to install, then ask about notifications.
 * Rendered only inside the signed-in workspace, so visitors and the login page never see it.
 * "Seen" is stored on the person's profile, so it does not come back on another browser.
 */
export default function WelcomeFlow({
  show,
  kinds,
  defaults,
  prefs,
  permissions,
  name,
}: {
  show: boolean;
  kinds: Record<string, { label: string; summary: string; permission: string | null }>;
  defaults: Record<string, Record<"app" | "push" | "email", boolean>>;
  prefs: Prefs;
  permissions: string[];
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"install" | "notify">("install");

  useEffect(() => {
    if (!show) return;
    // Let the workspace (and the launch splash) settle first; never interrupt the first paint.
    const timer = setTimeout(() => {
      setStep(isStandalone() ? "notify" : "install");
      setOpen(true);
    }, 1800);
    return () => clearTimeout(timer);
  }, [show]);

  async function finish() {
    setOpen(false);
    await fetch("/api/admin/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ op: "onboarded" }),
    }).catch(() => undefined);
  }

  const first = name.trim().split(/\s+/)[0] || "there";

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) void finish();
      }}
      title={step === "install" ? `Welcome, ${first}` : "Do you want notifications?"}
      description={
        step === "install"
          ? "Put Pavani on this device so it is one tap away."
          : "Choose what reaches you, and where. You can change this any time on your Account page."
      }
      footer={
        <div className="flex gap-2">
          {step === "install" ? (
            <>
              <button type="button" onClick={() => void finish()} className="press min-h-11 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/55 hover:text-white">
                Not now
              </button>
              <button type="button" onClick={() => setStep("notify")} className="press min-h-11 flex-1 border border-white/20 text-[10px] font-bold uppercase tracking-[0.14em] hover:border-white/40">
                Next: notifications
              </button>
            </>
          ) : (
            <button type="button" onClick={() => void finish()} className={`${PRIMARY} min-h-11 flex-1`}>
              Done
            </button>
          )}
        </div>
      }
    >
      {step === "install" ? (
        <InstallPanel onInstalled={() => setStep("notify")} />
      ) : (
        <NotificationSettings kinds={kinds} defaults={defaults} initial={prefs} permissions={permissions} compact />
      )}
    </Sheet>
  );
}
