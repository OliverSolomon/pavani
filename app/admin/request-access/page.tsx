import type { Metadata } from "next";
import Link from "next/link";
import RequestAccessForm from "./RequestAccessForm";

export const metadata: Metadata = { title: "Request access" };

/** Public: ask for a staff login. Someone who manages the team approves or declines it on the Team page. */
export default function RequestAccessPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm border border-white/10 bg-[#251e1a] p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-light.svg" alt="Pavani Realty Co" className="-mx-3 -my-6 h-24 w-auto" />
        <h1 className="mt-6 font-serif text-3xl">Request access</h1>
        <p className="mt-2 text-sm leading-relaxed text-white/60">For Pavani Realty Co staff and partners. An admin reviews each request and decides what you can use.</p>
        <RequestAccessForm />
        <Link href="/admin/login" className="mt-4 flex min-h-11 w-full items-center justify-center text-xs text-white/55 underline underline-offset-4">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
