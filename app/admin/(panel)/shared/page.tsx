import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import SharedApp from "./SharedApp";

export const metadata: Metadata = { title: "Shared · Pavani Workspace" };

/** Every member of staff has Shared; what each person sees is decided per item by the API. */
export default async function SharedPage() {
  await requireAdmin();
  return (
    <Suspense>
      <SharedApp />
    </Suspense>
  );
}
