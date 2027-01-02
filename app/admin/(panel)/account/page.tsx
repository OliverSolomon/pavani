import { requireAdmin } from "@/lib/auth/admin";
import { LEVEL_LABELS, levelOf, PERMISSIONS, permissionsFor, roleLabel, type LevelledModule } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { integrationValue, loadIntegrationSecrets } from "@/lib/integrations/secrets";
import { DEFAULT_CHANNELS, NOTIFICATION_KINDS, type NotificationPrefs } from "@/lib/notify";
import NotificationSettings from "@/components/admin/NotificationSettings";
import TestNotification from "@/components/admin/TestNotification";
import { InstallPanel } from "@/components/admin/WelcomeFlow";
import SignOutButton from "../SignOutButton";
import PasswordForm from "./PasswordForm";
import ProfileForm from "./ProfileForm";

export const metadata = { title: "Your account" };

const CARD = "border border-white/10 bg-[#251e1a] p-4 sm:p-6";
const HEADING = "text-[10px] font-bold uppercase tracking-[0.2em] text-white/45";

export default async function AccountPage() {
  const staff = await requireAdmin();
  await loadIntegrationSecrets();
  const pool = getPool();
  const profile = await pool
    ?.query<{ display_name: string | null; title: string | null; phone: string | null; bio: string | null; avatar_url: string | null; notify_prefs: NotificationPrefs }>(
      "SELECT display_name, title, phone, bio, avatar_url, notify_prefs FROM staff_profiles WHERE email = $1",
      [staff.email]
    )
    .catch(() => null);
  const row = profile?.rows[0];
  const granted = permissionsFor(staff);

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div>
        <h1 className="font-serif text-3xl">Your account</h1>
        <p className="mt-1 break-all text-sm text-white/55">{staff.email} · {staff.groupName ?? roleLabel(staff.role)}</p>
      </div>


      <section className={CARD} aria-labelledby="profile-heading">
        <h2 id="profile-heading" className={`${HEADING} mb-4`}>Profile</h2>
        <ProfileForm
          initial={{ email: staff.email, name: row?.display_name ?? staff.name, title: row?.title ?? "", phone: row?.phone ?? "", bio: row?.bio ?? "", avatarUrl: row?.avatar_url ?? null }}
        />
      </section>

      <section id="notifications" className={`${CARD} scroll-mt-20`} aria-labelledby="notify-heading">
        <h2 id="notify-heading" className={HEADING}>Notifications</h2>
        <p className="mb-4 mt-1 text-sm text-white/55">Do you want to be notified? Choose what reaches you and where: in the app, on your phone, or by email.</p>
        <NotificationSettings kinds={NOTIFICATION_KINDS} defaults={DEFAULT_CHANNELS} initial={row?.notify_prefs ?? {}} permissions={granted} />
        {!integrationValue("MAILTRAP_API_KEY") && <p className="mt-3 text-xs text-white/40">Email delivery is not set up on this server, so email choices are saved but not sent.</p>}
        <div className="mt-4"><TestNotification /></div>
      </section>

      <section id="install" className={`${CARD} scroll-mt-20`} aria-labelledby="install-heading">
        <h2 id="install-heading" className={`${HEADING} mb-4`}>Pavani on this device</h2>
        <InstallPanel />
      </section>


      <section className={CARD} aria-labelledby="access-heading">
        <h2 id="access-heading" className={HEADING}>Your access</h2>
        <p className="mt-1 text-sm text-white/55">{staff.groupName ? `You are in the ${staff.groupName} group.` : `Your role is ${roleLabel(staff.role)}.`} Ask a super admin to change it.</p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {PERMISSIONS.map((permission) => {
            const on = granted.includes(permission.id);
            const level = on && permission.levels ? levelOf(staff, permission.id as LevelledModule) : null;
            return <li key={permission.id} className={`border px-2.5 py-1 text-xs ${on ? "border-[#a8323c]/60 text-[#cea8aa]" : "border-white/10 text-white/30 line-through"}`}>{permission.label}{level ? ` · ${LEVEL_LABELS[level]}` : ""}</li>;
          })}
        </ul>
      </section>

      <section className={CARD} aria-labelledby="password-heading">
        <h2 id="password-heading" className={HEADING}>Change password</h2>
        <PasswordForm />
      </section>

      <div className="flex justify-end"><SignOutButton /></div>
    </div>
  );
}
