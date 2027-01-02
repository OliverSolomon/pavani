"use client";

import { useState } from "react";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/auth/passwords";

const LABEL = "text-[10px] font-bold uppercase tracking-[0.22em] text-white/55";
const FIELD = "mt-2 w-full border border-white/15 bg-transparent px-4 py-3 text-sm text-[#faf8f4] outline-none focus:border-[#a8323c] read-only:text-white/70";
const BUTTON =
  "press mt-6 min-h-12 w-full border border-[#a8323c] bg-[#82000d] text-[10px] font-bold uppercase tracking-[0.22em] text-[#faf8f4] hover:bg-[#631c20] disabled:opacity-60";

export default function SetPasswordForm({ token, email, expiresAt }: { token: string; email: string; expiresAt: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const problem = password ? passwordProblem(password) : null;
  const mismatch = Boolean(confirm) && confirm !== password;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const issue = passwordProblem(password) ?? (password !== confirm ? "The two passwords are not the same." : null);
    if (issue) {
      setError(issue);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/set-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password, confirm }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; email?: string; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "The password could not be saved. Please try again.");
      window.location.assign(`/admin/login?${new URLSearchParams({ email: data.email || email, set: "1" })}`);
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof Error ? failure.message : "The password could not be saved. Please try again.");
    }
  }

  return (
    <form onSubmit={submit} className="mt-6" noValidate>
      {error && (
        <p role="alert" className="mb-5 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">
          {error}
        </p>
      )}
      <label htmlFor="set-email" className={LABEL}>Work email</label>
      <input id="set-email" type="email" readOnly value={email} autoComplete="username" className={FIELD} />

      <div className="mt-5 flex items-center justify-between">
        <label htmlFor="set-password" className={LABEL}>New password</label>
        <button type="button" onClick={() => setVisible((shown) => !shown)} className="min-h-8 text-xs text-white/55 underline underline-offset-4">
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      <input
        id="set-password"
        type={visible ? "text" : "password"}
        required
        minLength={MIN_PASSWORD_LENGTH}
        maxLength={MAX_PASSWORD_LENGTH}
        autoComplete="new-password"
        autoFocus
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        aria-describedby="set-password-rule"
        className={FIELD}
      />
      <p id="set-password-rule" className={`mt-1.5 text-xs ${problem ? "text-[#f0a08a]" : "text-white/50"}`}>
        {problem ?? `At least ${MIN_PASSWORD_LENGTH} characters, with a mix of different characters.`}
      </p>

      <label htmlFor="set-confirm" className={`${LABEL} mt-5 block`}>Type it again</label>
      <input
        id="set-confirm"
        type={visible ? "text" : "password"}
        required
        autoComplete="new-password"
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
        aria-invalid={mismatch}
        className={FIELD}
      />
      {mismatch && <p className="mt-1.5 text-xs text-[#f0a08a]">The two passwords are not the same yet.</p>}

      <button type="submit" disabled={busy} className={BUTTON}>
        {busy ? "Saving" : "Set password"}
      </button>
      <p className="mt-4 text-xs leading-relaxed text-white/45">
        This link works once and expires{" "}
        {new Date(expiresAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Setting a password signs this account out on every other device.
      </p>
    </form>
  );
}
