import "server-only";
import { adminFromRequest, type StaffMember } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";

/**
 * The Google connection is shared by Search and Google Ads, so managing either may manage the account itself.
 * Each service's own settings need Manage on that service: Search Console and Analytics on Search, Ads on Google Ads.
 */
export async function googleAdmin(request: Request, level: "view" | "manage") {
  return adminFromRequest(request, level === "manage" ? ["search:manage", "ads:manage"] : ["search", "ads"]);
}

export const canManage = (staff: StaffMember, service: "search" | "ads") => can(staff, `${service}:manage`);
