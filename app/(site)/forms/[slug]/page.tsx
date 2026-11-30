import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import FormScreen from "@/components/forms/FormScreen";
import { getPool } from "@/lib/db";
import type { FormSettings, FormStatus, Question } from "@/lib/forms";
import { formBySlug } from "@/lib/formSlugs";

// Each form is read live so a closed form stops taking answers at once.
export const dynamic = "force-dynamic";

interface PublicForm {
  slug: string;
  title: string;
  description: string;
  questions: Question[];
  settings: FormSettings;
  status: FormStatus;
  property_title: string | null;
}

/** The form for this link, or for an older link name it used to have. Drafts are not public. */
async function load(slug: string) {
  const pool = getPool();
  if (!pool) return null;
  try {
    const found = await formBySlug<PublicForm>(pool, slug, "f.title, f.description, f.questions, f.settings, f.status, f.property_title");
    return found && found.form.status !== "draft" ? found : null;
  } catch (error) {
    console.error("Public form lookup failed:", error);
    return null;
  }
}

export async function generateMetadata({ params }: PageProps<"/forms/[slug]">): Promise<Metadata> {
  const found = await load((await params).slug);
  if (!found) return { title: "Form not found", robots: { index: false, follow: false } };
  const { form } = found;
  const description = form.description.slice(0, 160) || "A short form from Pavani Realty Co.";
  return {
    title: form.title,
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: `/forms/${form.slug}` },
    openGraph: { title: form.title, description, type: "website", siteName: "Pavani Realty Co", url: `/forms/${form.slug}` },
  };
}

export default async function PublicFormPage({ params, searchParams }: PageProps<"/forms/[slug]">) {
  const { slug } = await params;
  const found = await load(slug);
  if (!found) notFound();
  const src = (await searchParams).src;
  const source = typeof src === "string" ? src.slice(0, 100) : null;
  // A renamed form keeps its old links: send them to the current one, keeping where they came from.
  if (found.current) permanentRedirect(`/forms/${found.current}${source ? `?src=${encodeURIComponent(source)}` : ""}`);
  const { form } = found;
  return <FormScreen form={form} source={source} closed={form.status === "closed"} />;
}
