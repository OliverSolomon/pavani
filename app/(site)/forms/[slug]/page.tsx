import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPool } from "@/lib/db";
import type { FormSettings, FormStatus, Question } from "@/lib/forms";
import FormClient from "./FormClient";

// Each form is read live so a closed form stops taking answers at once.
export const dynamic = "force-dynamic";

interface PublicForm {
  title: string;
  description: string;
  questions: Question[];
  settings: FormSettings;
  status: FormStatus;
  property_title: string | null;
}

async function load(slug: string): Promise<PublicForm | null> {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  try {
    const result = await getPool()?.query<PublicForm>("SELECT title, description, questions, settings, status, property_title FROM forms WHERE slug = $1", [slug]);
    const form = result?.rows[0] ?? null;
    return form && form.status !== "draft" ? form : null;
  } catch (error) {
    console.error("Public form lookup failed:", error);
    return null;
  }
}

export async function generateMetadata({ params }: PageProps<"/forms/[slug]">): Promise<Metadata> {
  const form = await load((await params).slug);
  if (!form) return { title: "Form not found", robots: { index: false, follow: false } };
  const description = form.description.slice(0, 160) || "A short form from Pavani Realty Co.";
  return {
    title: form.title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title: form.title, description, type: "website", siteName: "Pavani Realty Co" },
  };
}

export default async function PublicFormPage({ params, searchParams }: PageProps<"/forms/[slug]">) {
  const { slug } = await params;
  const form = await load(slug);
  if (!form) notFound();
  const src = (await searchParams).src;
  const required = form.questions.some((question) => question.required);

  return (
    <div className="min-h-svh bg-[#FAF8F4]">
      <header className="border-b border-[#82000D]/10 bg-[#FAF8F4]/95 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-16 w-full max-w-2xl items-center px-4 sm:h-20 sm:px-6">
          <Link href="/" aria-label="Pavani Realty Co home" className="press inline-flex min-h-11 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- the site's SVG wordmark */}
            <img src="/logo-crimson.svg" alt="Pavani Realty Co" className="h-9 w-auto sm:h-11" />
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
        <p className="eyebrow break-words">{form.property_title ? form.property_title : "Pavani Realty Co"}</p>
        <h1 className="mt-4 break-words font-serif text-[2.5rem] font-light leading-[1.05] text-[#1C1714] sm:text-5xl">{form.title}</h1>
        {form.description && <p className="mt-5 max-w-xl whitespace-pre-line text-[15px] leading-relaxed text-[#1C1714]/70">{form.description}</p>}

        {form.status === "closed" ? (
          <div className="mt-10 border border-[#82000D]/10 bg-white px-6 py-12 text-center">
            <p className="font-serif text-2xl text-[#1C1714]">This form has closed</p>
            <p className="mx-auto mt-3 max-w-sm text-[14px] leading-relaxed text-[#1C1714]/65">It is no longer taking responses. Thank you for your interest.</p>
            <Link href="/contact" className="btn-crimson mx-auto mt-8 inline-flex h-12 items-center px-7 text-[10px] font-bold uppercase tracking-[0.3em]" style={{ boxShadow: "none" }}>Contact Pavani</Link>
          </div>
        ) : (
          <>
            {required && <p className="mt-6 text-[12px] text-[#1C1714]/50"><span className="text-[#82000D]">*</span> marks a required question.</p>}
            <FormClient slug={slug} questions={form.questions} confirmation={form.settings?.confirmation || "Thank you. Your answers have been sent."} source={typeof src === "string" ? src : null} />
          </>
        )}
      </main>
    </div>
  );
}
