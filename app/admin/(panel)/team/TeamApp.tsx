"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PiCopy, PiPencilSimple, PiPlus, PiShieldCheck, PiTrash, PiUsersFour } from "react-icons/pi";
import { Avatar } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import { addStaff, changeStaffRole, deleteGroup, removeStaff, saveGroup, setStaffActive, setStaffGroup } from "@/app/admin/team-actions";
import { PERMISSIONS, ROLES, roleLabel, type Permission, type StaffRole } from "@/lib/auth/roles";

export interface TeamMember {
  email: string;
  name: string | null;
  role: StaffRole;
  active: boolean;
  owner: boolean;
  groupId?: string | null;
  avatarUrl?: string | null;
}

export interface StaffGroup {
  id: string;
  name: string;
  description: string;
  permissions: Permission[];
  members: number;
}

type Result = { ok: true; tempPassword?: string } | { ok: false; error: string };
const field = "min-h-11 w-full min-w-0 border border-white/15 bg-[#1c1714] px-3 text-base outline-none focus:border-[#a8323c] sm:text-sm";
const GROUP_PERMISSIONS = PERMISSIONS.filter((permission) => permission.id !== "users");

export default function TeamApp({ members, me, groups }: { members: TeamMember[]; me: string; groups: StaffGroup[] }) {
  const [form, setForm] = useState({ email: "", name: "", role: "sales" as StaffRole, groupId: "" });
  const [created, setCreated] = useState<{ email: string; password?: string } | null>(null);
  const [editing, setEditing] = useState<Omit<StaffGroup, "members" | "id"> & { id?: string } | null>(null);
  const [busy, start] = useTransition();

  function run(work: () => Promise<Result>, done?: (password?: string) => void, success?: string) {
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.error);
      else { if (success) toast.success(success); done?.(result.tempPassword); }
    });
  }

  const roleOptions = ROLES.map((role) => ({ value: role.id, label: role.label, hint: role.summary }));
  const groupOptions = [{ value: "", label: "Use their role", hint: "No custom group" }, ...groups.map((group) => ({ value: group.id, label: group.name, hint: `${group.permissions.length} modules` }))];

  return (
    <div className="max-w-5xl">
      <h1 className="font-serif text-3xl">Team</h1>
      <p className="mt-1 text-sm text-white/55">Choose who can sign in and what each person can use. Roles cover the usual cases; groups let you pick modules exactly.</p>

      {created && (
        <div role="status" className="mt-4 border border-[#a8323c]/50 bg-[#82000d]/15 p-4 text-sm">
          <p>{created.email} can now sign in.</p>
          {created.password ? (
            <>
              <p className="mt-1 text-white/65">Share this temporary password privately. It is shown only once, and they can also sign in with an email code.</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 break-all bg-[#1c1714] px-3 py-2 text-xs">{created.password}</code>
                <button type="button" aria-label="Copy temporary password" onClick={() => { void navigator.clipboard.writeText(created.password!); toast.success("Copied"); }} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20"><PiCopy size={16} /></button>
              </div>
            </>
          ) : <p className="mt-1 text-white/65">They already have a login, so they can use their existing password.</p>}
        </div>
      )}

      <form
        className="mt-6 grid gap-3 border border-white/10 bg-[#251e1a] p-4 md:grid-cols-[1.3fr_1fr_1fr_1fr_auto] md:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const email = form.email.trim().toLowerCase();
          run(() => addStaff(form.email, form.name, form.role), (password) => {
            if (form.groupId) void setStaffGroup(email, form.groupId);
            setCreated({ email, password });
            setForm({ email: "", name: "", role: "sales", groupId: "" });
          }, "Added to the team");
        }}
      >
        <label className="text-xs text-white/55">Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={`${field} mt-1`} /></label>
        <label className="text-xs text-white/55">Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={`${field} mt-1`} /></label>
        <div className="text-xs text-white/55">Role<div className="mt-1"><Select value={form.role} onChange={(role) => setForm({ ...form, role: role as StaffRole })} options={roleOptions} label="Role" /></div></div>
        <div className="text-xs text-white/55">Group<div className="mt-1"><Select value={form.groupId} onChange={(groupId) => setForm({ ...form, groupId })} options={groupOptions} label="Group" /></div></div>
        <button type="submit" disabled={busy} className="press inline-flex min-h-11 items-center justify-center gap-2 bg-[#82000d] px-5 text-[10px] font-bold uppercase tracking-[0.14em] disabled:opacity-60"><PiPlus size={14} aria-hidden="true" /> Add</button>
      </form>

      <ul className="mt-6 divide-y divide-white/10 border border-white/10 bg-[#251e1a]">
        {members.map((member) => {
          const locked = member.owner || member.email === me;
          const group = groups.find((item) => item.id === member.groupId);
          return (
            <li key={member.email} className="flex flex-wrap items-center gap-3 p-4">
              <Avatar person={{ email: member.email, name: member.name || member.email, avatarUrl: member.avatarUrl }} size={36} ring={false} />
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm">{member.name || member.email}{member.email === me && <span className="text-white/45"> (you)</span>}</p>
                {member.name && <p className="truncate text-xs text-white/50">{member.email}</p>}
                {!member.active && <p className="mt-0.5 text-xs text-[#f0a08a]">Deactivated</p>}
              </div>
              {locked ? (
                <span className="border border-[#a8323c]/50 px-3 py-2 text-xs text-[#cea8aa]">{roleLabel(member.role)}{member.owner ? " · Owner" : ""}</span>
              ) : (
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  <div className="w-full sm:w-40"><Select value={member.role} disabled={busy} onChange={(role) => run(() => changeStaffRole(member.email, role as StaffRole), undefined, "Role changed")} options={roleOptions} label={`Role for ${member.email}`} /></div>
                  <div className="w-full sm:w-44"><Select value={member.groupId ?? ""} disabled={busy} onChange={(groupId) => run(() => setStaffGroup(member.email, groupId || null), undefined, groupId ? "Added to the group" : "Back on their role")} options={groupOptions} label={`Group for ${member.email}`} /></div>
                  <button type="button" disabled={busy} onClick={() => run(() => setStaffActive(member.email, !member.active), undefined, member.active ? "Deactivated" : "Reactivated")} className="min-h-11 flex-1 border border-white/20 px-3 text-xs disabled:opacity-60 sm:flex-none">{member.active ? "Deactivate" : "Reactivate"}</button>
                  <button type="button" disabled={busy} aria-label={`Remove ${member.email}`} onClick={async () => { if (await confirmDialog({ title: "Remove from the team?", body: `${member.email} will lose access straight away.`, confirmLabel: "Remove", danger: true })) run(() => removeStaff(member.email), undefined, "Removed"); }} className="flex h-11 w-11 items-center justify-center text-[#f0a08a] disabled:opacity-60"><PiTrash size={16} /></button>
                </div>
              )}
              {group && !locked && <p className="w-full pl-12 text-[11px] text-[#b9a8ff]">Group “{group.name}” decides their access: {group.permissions.map((id) => PERMISSIONS.find((permission) => permission.id === id)?.label).join(", ") || "nothing yet"}.</p>}
            </li>
          );
        })}
      </ul>


      <section className="mt-10" aria-labelledby="groups-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="groups-heading" className="font-serif text-2xl">Groups</h2>
            <p className="mt-1 text-sm text-white/55">A group is a custom set of modules, for example “Viewings” with only WhatsApp. People in a group get exactly its modules.</p>
          </div>
          <button type="button" onClick={() => setEditing({ name: "", description: "", permissions: [] })} className="press inline-flex min-h-11 items-center gap-2 border border-[#a8323c] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#cea8aa]"><PiPlus size={14} /> New group</button>
        </div>
        {groups.length === 0 ? (
          <p className="mt-4 border border-dashed border-white/15 px-6 py-8 text-center text-sm text-white/50">No custom groups yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {groups.map((group) => (
              <li key={group.id} className="border border-white/10 bg-[#251e1a] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium"><PiUsersFour size={16} aria-hidden="true" className="text-[#b9a8ff]" />{group.name}</p>
                    {group.description && <p className="mt-1 text-xs text-white/50">{group.description}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-white/45">{group.members} {group.members === 1 ? "person" : "people"}</span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {group.permissions.length ? group.permissions.map((id) => <li key={id} className="border border-white/12 px-2 py-0.5 text-[11px] text-white/70">{PERMISSIONS.find((permission) => permission.id === id)?.label}</li>) : <li className="text-xs text-white/40">To-dos and Shared only</li>}
                </ul>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setEditing({ id: group.id, name: group.name, description: group.description, permissions: group.permissions })} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs text-[#cea8aa]"><PiPencilSimple size={13} /> Edit</button>
                  <button type="button" onClick={async () => { if (await confirmDialog({ title: `Delete “${group.name}”?`, body: group.members ? `${group.members} people go back to their roles.` : "Nobody is in it.", confirmLabel: "Delete", danger: true })) run(() => deleteGroup(group.id), undefined, "Group deleted"); }} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs text-[#f0a08a]"><PiTrash size={13} /> Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="mt-10 text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">What each role can use</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {ROLES.map((role) => (
          <div key={role.id} className="border border-white/10 bg-[#251e1a] p-4">
            <dt className="flex items-center gap-2 text-sm"><PiShieldCheck size={15} aria-hidden="true" className="text-white/40" />{role.label}</dt>
            <dd className="mt-1 text-xs leading-relaxed text-white/55">{role.summary}</dd>
          </div>
        ))}
      </dl>

      {editing && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          title={editing.id ? "Edit group" : "New group"}
          description="Tick the modules people in this group can open. To-dos, Shared and their Account are always available. Forms come with Leads."
          footer={<button type="button" disabled={busy || !editing.name.trim()} onClick={() => run(() => saveGroup(editing), () => setEditing(null), editing.id ? "Group saved" : "Group created")} className="press min-h-11 w-full border border-[#a8323c] bg-[#82000d] text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4] disabled:opacity-40">{busy ? "Saving" : "Save group"}</button>}
        >
          <div className="grid gap-4">
            <label className="text-xs text-white/55">Name<input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="e.g. Viewings" className={`${field} mt-1`} /></label>
            <label className="text-xs text-white/55">What it is for<input value={editing.description} onChange={(event) => setEditing({ ...editing, description: event.target.value })} placeholder="Optional" className={`${field} mt-1`} /></label>
            <fieldset>
              <legend className="mb-2 text-xs text-white/55">Modules</legend>
              <ul className="grid gap-1.5">
                {GROUP_PERMISSIONS.map((permission) => {
                  const on = editing.permissions.includes(permission.id);
                  return (
                    <li key={permission.id}>
                      <label className={`flex min-h-14 cursor-pointer items-center gap-3 border px-3 transition-colors ${on ? "border-[#a8323c] bg-[#82000d]/15" : "border-white/12"}`}>
                        <input type="checkbox" checked={on} onChange={() => setEditing({ ...editing, permissions: on ? editing.permissions.filter((id) => id !== permission.id) : [...editing.permissions, permission.id] })} className="h-4 w-4 accent-[#a8323c]" />
                        <span><span className="block text-sm">{permission.label}</span><span className="block text-xs text-white/45">{permission.summary}</span></span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </div>
        </Sheet>
      )}
    </div>
  );
}
