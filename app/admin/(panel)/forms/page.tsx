import { requireAdmin } from "@/lib/auth/admin";
import FormsHome from "./FormsHome";

export const metadata = { title: "Forms" };

export default async function FormsPage() {
  await requireAdmin("leads");
  return <FormsHome />;
}
