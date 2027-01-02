import { currentStaff } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

/**
 * Lets the public website know whether the visitor is signed in to the workspace, so it can show the signed-in bar
 * and, with Content access, on-page editing (components/SiteEditor.tsx). Visitors who are not signed in get
 * { signedIn: false } and nothing else. Pavani's Content permission has no levels, so whoever may edit also publishes.
 */
export async function GET() {
  const staff = await currentStaff().catch(() => null);
  const headers = { "cache-control": "private, no-store", "x-robots-tag": "noindex" };
  if (!staff) return Response.json({ signedIn: false }, { headers });
  const content = can(staff, "content");
  return Response.json({ signedIn: true, name: staff.name, email: staff.email, canEdit: content, canPublish: content }, { headers });
}
