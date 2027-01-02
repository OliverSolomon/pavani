"use client";

import { useState } from "react";

const LABEL = "text-[10px] font-bold uppercase tracking-[0.22em] text-white/55";
const FIELD = "mt-2 w-full border border-white/15 bg-transparent px-4 py-3 text-sm text-[#faf8f4] outline-none focus:border-[#a8323c]";
const BUTTON =
  "press mt-6 min-h-12 w-full border border-[#a8323c] bg-[#82000d] text-[10px] font-bold uppercase tracking-[0.22em] text-[#faf8f4] hover:bg-[#631c20] disabled:opacity-60";

export default function RequestAccessForm() {
  const [form, setForm] = useState({ name: "", email: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/access-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "We could not send that request. Please try again.");
      setSent(data.message || "Request sent. You'll get an email once it's approved.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "We could not send that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="mt-6 border border-[#a8323c]/50 bg-[#82000d]/15 p-4 text-sm leading-relaxed">
        {sent}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6">
      {error && (
        <p role="alert" className="mb-5 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">
          {error}
        </p>
      )}
      <label htmlFor="ra-name" className={LABEL}>Your name</label>
      <input id="ra-name" required maxLength={80} autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={FIELD} />
      <label htmlFor="ra-email" className={`${LABEL} mt-5 block`}>Work email</label>
      <input id="ra-email" type="email" required maxLength={200} autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={FIELD} />
      <label htmlFor="ra-message" className={`${LABEL} mt-5 block`}>Your role or a message (optional)</label>
      <textarea id="ra-message" rows={3} maxLength={500} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} placeholder="For example: sales agent, Westlands office" className={`${FIELD} resize-y`} />
      {/* Hidden from people; automated submissions fill it in and are quietly dropped. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="ra-website">Website</label>
        <input id="ra-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} />
      </div>
      <button type="submit" disabled={busy} className={BUTTON}>
        {busy ? "Sending" : "Send request"}
      </button>
    </form>
  );
}
