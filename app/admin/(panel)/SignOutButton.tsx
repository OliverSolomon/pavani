"use client";

import { PiSignOut } from "react-icons/pi";
import { authClient } from "@/lib/auth/client";

export default function SignOutButton({ compact = false }: { compact?: boolean }) {
  async function signOut() {
    await authClient.signOut();
    window.location.assign("/admin/login");
  }
  if (compact) {
    return (
      <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="press flex h-10 w-10 shrink-0 items-center justify-center text-white/50 hover:text-[#faf8f4]">
        <PiSignOut size={18} aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={signOut}
      className="press inline-flex min-h-11 shrink-0 items-center gap-2 border border-white/15 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/70 hover:text-[#faf8f4]"
    >
      <PiSignOut size={15} aria-hidden="true" />
      Sign out
    </button>
  );
}
