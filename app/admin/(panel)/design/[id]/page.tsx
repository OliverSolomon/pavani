import { notFound, redirect } from "next/navigation";

/**
 * Share notifications link to /admin/design/<id>. The editor itself is full
 * screen at /design-studio/<id>, which checks the role or the share.
 */
export default async function DesignLink({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  redirect(`/design-studio/${id}`);
}
