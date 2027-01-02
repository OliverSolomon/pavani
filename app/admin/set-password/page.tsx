import type { Metadata } from "next";
import Link from "next/link";
import { readPasswordToken, type TokenState } from "@/lib/auth/invites";
import SetPasswordForm from "./SetPasswordForm";

// The token is in the address, so it must never travel to another site in a Referer header.
export const metadata: Metadata = { title: "Set your password", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const PROBLEMS: Record<Exclude<TokenState["state"], "valid">, { title: string; body: string }> = {
  expired: { title: "This link has expired", body: "Links work for 72 hours. Ask the person who added you to send a new link from the Team page." },
  used: { title: "This link was already used", body: "Your password is set. Sign in with it, or ask for a new link if you have forgotten it." },
  invalid: { title: "This link does not work", body: "Check that you opened the whole link from the email or message. If it still does not work, ask for a new one." },
};

/** Public: choose a password from a single-use link. Styled like the staff sign-in. */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  let state: TokenState = { state: "invalid" };
  try {
    state = await readPasswordToken(token);
  } catch (error) {
    console.error("Set-password link could not be read:", error);
  }
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm border border-white/10 bg-[#251e1a] p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-light.svg" alt="Pavani Realty Co" className="-mx-3 -my-6 h-24 w-auto" />
        {state.state === "valid" ? (
          <>
            <h1 className="mt-6 font-serif text-3xl">{state.purpose === "invite" ? "Set your password" : "Set a new password"}</h1>
            <p className="mt-2 text-sm leading-relaxed text-white/60">Choose a password for the Pavani staff workspace. You will use it with your email to sign in.</p>
            <SetPasswordForm token={token} email={state.email} expiresAt={state.expiresAt} />
          </>
        ) : (
          <>
            <h1 className="mt-6 font-serif text-3xl">{PROBLEMS[state.state].title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-white/65">{PROBLEMS[state.state].body}</p>
            <Link href="/admin/login" className="press mt-6 flex min-h-12 w-full items-center justify-center border border-[#a8323c] bg-[#82000d] text-[10px] font-bold uppercase tracking-[0.22em] text-[#faf8f4] hover:bg-[#631c20]">
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
