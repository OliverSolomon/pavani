import type { Metadata } from "next";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import { SUGGESTED_CATEGORIES } from "@/lib/todoShared";
import TasksApp from "./TasksApp";

export const metadata: Metadata = { title: "To-dos · Pavani Workspace" };

/** Every member of staff has To-dos; what each person sees is decided per to-do by the API. */
export default async function TasksPage() {
  await requireAdmin();
  return (
    <Suspense>
      <TasksApp suggestions={SUGGESTED_CATEGORIES} />
    </Suspense>
  );
}
