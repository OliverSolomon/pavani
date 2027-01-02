import Link from "next/link";
import LoginForm from "./LoginForm";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string; email?: string; set?: string }>;
}) {
  const { denied, email, set } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm border border-white/10 bg-[#251e1a] p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-light.svg" alt="Pavani Realty Co" className="-mx-3 -my-6 h-24 w-auto" />
        <h1 className="mt-6 font-serif text-3xl">Staff sign in</h1>
        <LoginForm denied={denied === "1"} initialEmail={(email ?? "").slice(0, 200)} passwordSet={set === "1"} />
        <p className="mt-6 border-t border-white/10 pt-4 text-center text-xs text-white/55">
          No account yet?{" "}
          <Link href="/admin/request-access" className="text-[#e8b4b7] underline underline-offset-4">
            Request access
          </Link>
        </p>
      </div>
    </main>
  );
}
