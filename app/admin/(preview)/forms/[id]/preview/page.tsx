import { Cormorant_Garamond } from "next/font/google";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import type { FormSettings, FormStatus, Question } from "@/lib/forms";
import PreviewClient from "./PreviewClient";

export const metadata = { title: "Form preview" };
export const dynamic = "force-dynamic";

// The public form's light title weight, which the workspace does not load.
const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["300", "400", "500", "600", "700"] });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The form exactly as respondents see it, in any status. Nothing is saved, sent or notified. */
export default async function FormPreviewPage({ params, searchParams }: PageProps<"/admin/forms/[id]/preview">) {
  await requireAdmin("leads");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const result = await getPool()?.query<{ id: string; slug: string; title: string; description: string; questions: Question[]; settings: FormSettings; status: FormStatus; property_title: string | null }>(
    "SELECT id, slug, title, description, questions, settings, status, property_title FROM forms WHERE id = $1",
    [id]
  );
  const form = result?.rows[0];
  if (!form) notFound();
  const embed = (await searchParams).embed === "1";
  return (
    <div className={`${cormorant.variable} [color-scheme:light]`}>
      <PreviewClient initial={form} embed={embed} />
    </div>
  );
}
