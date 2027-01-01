import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import AdsApp from "./AdsApp";

export const metadata = { title: "Google Ads" };

export default async function AdsPage() {
  const staff = await requireAdmin("ads");
  return <AdsApp canManageConnection={can(staff, ["ads:manage", "search:manage"])} />;
}
