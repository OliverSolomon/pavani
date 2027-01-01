import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { googleRedirectUri } from "@/lib/google/auth";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";
import GoogleApp from "./GoogleApp";

export const metadata = { title: "Google" };

/** Workspace → Google: the one Google connection behind Search and Google Ads. Anyone with either can see it. */
export default async function GooglePage({ searchParams }: { searchParams: Promise<{ googleConnected?: string; googleError?: string }> }) {
  const staff = await requireAdmin(["search", "ads"]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const params = await searchParams;
  return (
    <GoogleApp
      initial={toStatus(await getGoogleSettings())}
      canManage={{ search: can(staff, "search:manage"), ads: can(staff, "ads:manage") }}
      redirectUri={googleRedirectUri(origin)}
      message={{ connected: params.googleConnected, error: params.googleError }}
    />
  );
}
