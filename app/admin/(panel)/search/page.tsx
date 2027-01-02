import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import SearchApp from "./SearchApp";

export const metadata = { title: "SEO & Indexing" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const staff = await requireAdmin("search");
  const { tab } = await searchParams;
  return <SearchApp canEdit={can(staff, "search:edit")} canManage={can(staff, ["search:manage", "ads:manage"])} initialTab={tab === "indexing" || tab === "health" ? tab : "overview"} />;
}
