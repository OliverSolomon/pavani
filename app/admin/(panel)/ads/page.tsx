import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import AdsApp from "./AdsApp";

export const metadata = { title: "Google Ads" };

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ promote?: string }> }) {
  const staff = await requireAdmin("ads");
  // "Promote with Google Ads" quick actions (components/admin/PromoteActions.tsx) open the builder on that page.
  const { promote } = await searchParams;
  const preset = promote && /^(property|post):[A-Za-z0-9._-]{1,120}$/.test(promote) && can(staff, "ads:edit") ? promote : null;
  return <AdsApp canManageConnection={can(staff, ["ads:manage", "search:manage"])} promote={preset} />;
}
