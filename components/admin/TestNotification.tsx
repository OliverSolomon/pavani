"use client";

import { useState } from "react";
import { toast } from "sonner";

/** Sends this person one test notification through every channel they have on. */
export default function TestNotification() {
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ op: "test" }),
      });
      if (!response.ok) throw new Error();
      toast.success("Test sent. It should arrive in a few seconds.");
    } catch {
      toast.error("The test could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void send()}
      className="press min-h-11 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] hover:border-white/40 disabled:opacity-50"
    >
      {busy ? "Sending…" : "Send a test notification"}
    </button>
  );
}
