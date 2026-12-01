import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import FormEditor from "./FormEditor";

export const metadata = { title: "Form" };

export default async function FormPage({ params }: PageProps<"/admin/forms/[id]">) {
  await requireAdmin("leads");
  const { id } = await params;
  return (
    <Suspense fallback={<div className="h-40 animate-pulse bg-white/[0.04]" />}>
      <FormEditor id={id} />
    </Suspense>
  );
}
