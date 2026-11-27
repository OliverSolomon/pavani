import { requireAdmin } from "@/lib/auth/admin";
import NotificationsApp from "./NotificationsApp";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  await requireAdmin();
  return <NotificationsApp />;
}
