import { PiWifiSlash } from "react-icons/pi";

// Cached by the admin service worker and shown when a page cannot load. proxy.ts lets it through
// without a session, and it sits outside (panel), so it never links the install manifest.
export const metadata = { title: "Offline · Pavani Workspace" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-center">
      <div className="max-w-sm">
        <PiWifiSlash size={36} aria-hidden="true" className="mx-auto text-[#cea8aa]" />
        <h1 className="mt-4 font-serif text-3xl">You are offline</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          Pavani needs a connection to load this page. Anything you shared from your phone is kept and saves when you are back online.
        </p>
        {/* A plain link, so the tap is a real page load that tries the network again. */}
        <a href="/admin" className="press mt-6 inline-flex min-h-11 items-center border border-[#a8323c] bg-[#82000d] px-5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4]">
          Try again
        </a>
      </div>
    </main>
  );
}
