"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { PiCopy, PiKey, PiLockSimple, PiMagnifyingGlass, PiPencilSimple, PiPlus, PiShieldCheck, PiTrash, PiUsersFour } from "react-icons/pi";
import { Avatar } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import Select from "@/components/admin/Select";
import PasswordField from "@/components/admin/PasswordField";
import Sheet from "@/components/admin/Sheet";
import { addStaff, changeStaffRole, deleteGroup, removeStaff, saveGroup, setStaffActive, setStaffGroup, setStaffPassword } from "@/app/admin/team-actions";
import { passwordProblem } from "@/lib/auth/passwords";
import { canAssignRole, grant, LEVEL_LABELS, levelOf, PERMISSIONS, permissionLabels, ROLES, roleLabel, type Level, type LevelledModule, type Permission, type StaffRole } from "@/lib/auth/roles";

export interface TeamMember {
  email: string;
  name: string | null;
  role: StaffRole;
  active: boolean;
  /** A founding owner from ADMIN_EMAILS: always a super admin, locked here, though their password can be set. */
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

type Result = { ok: true; newLogin?: boolean } | { ok: false; error: string };
const field = "min-h-11 w-full min-w-0 border border-white/15 bg-[#1c1714] px-3 text-base outline-none focus:border-[#a8323c] sm:text-sm";
const LABEL = "text-sm font-medium text-white/80";
const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#a8323c] bg-[#82000d] px-4 text-sm font-semibold text-[#faf8f4] hover:bg-[#9a0a18] disabled:opacity-40";
const SECONDARY = "press inline-flex min-h-10 items-center justify-center gap-1.5 border border-white/20 px-3 text-sm text-white/85 hover:border-white/40 hover:text-white disabled:opacity-40";
const CHIP = "inline-flex items-center gap-1 border px-2 py-0.5 text-xs";
const GROUP_PERMISSIONS = PERMISSIONS.filter((permission) => permission.id !== "users");

type Editing = { member: TeamMember; role: StaffRole; groupId: string };

export default function TeamApp({ members, me, myRole, pending = [], groups }: { members: TeamMember[]; me: string; myRole: StaffRole; pending?: { email: string; titles: string[] }[]; groups: StaffGroup[] }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", role: "sales" as StaffRole, groupId: "", password: "" });
  const [created, setCreated] = useState<{ email: string; password: string; newLogin: boolean } | null>(null);
  const [resetting, setResetting] = useState<{ email: string; name: string; password: string } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [editingGroup, setEditingGroup] = useState<Omit<StaffGroup, "members" | "id"> & { id?: string } | null>(null);
  const [query, setQuery] = useState("");
  const [busy, start] = useTransition();

  function run(work: () => Promise<Result>, done?: (newLogin?: boolean) => void, success?: string) {
    start(async () => {
      const result = await work();
      if (!result.ok) toast.error(result.error);
      else { if (success) toast.success(success); done?.(result.newLogin); }
    });
  }

  // Nobody gives a role above their own, so admins are not offered Super admin.
  const roleOptions = ROLES.filter((role) => canAssignRole(myRole, role.id)).map((role) => ({ value: role.id, label: role.label, hint: role.summary }));
  const groupOptions = [{ value: "", label: "Use their role", hint: "No custom group" }, ...groups.map((group) => ({ value: group.id, label: group.name, hint: `${permissionLabels(group.permissions).length} modules` }))];
  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    return text ? members.filter((member) => `${member.name ?? ""} ${member.email} ${roleLabel(member.role)}`.toLowerCase().includes(text)) : members;
  }, [members, query]);
  const counts = { active: members.filter((member) => member.active).length, off: members.filter((member) => !member.active).length };

  function openAdd(email = "", role: StaffRole = "sales") {
    setForm({ email, name: "", role, groupId: "", password: "" });
    setAdding(true);
  }

  function saveEdit(edit: Editing) {
    const { member, role, groupId } = edit;
    run(async () => {
      // Group first: a super admin moving into a group is checked against the last-super-admin rule with their current role.
      if ((member.groupId ?? "") !== groupId) {
        const grouped = await setStaffGroup(member.email, groupId || null);
        if (!grouped.ok) return grouped;
      }
      if (member.role !== role) return changeStaffRole(member.email, role);
      return { ok: true };
    }, () => setEditing(null), "Access saved");
  }

  return (
    <div className="max-w-5xl pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl">Team</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/65">Who can sign in and what each person can use. Roles cover the usual cases; groups pick modules exactly.</p>
        </div>
        <button type="button" onClick={() => openAdd()} className={PRIMARY}><PiPlus size={15} aria-hidden="true" /> Add someone</button>
      </div>

      {created && (
        <div role="status" className="mt-5 border border-[#a8323c]/50 bg-[#82000d]/15 p-4 text-sm">
          <p>{created.email} can now sign in with the password you set{created.newLogin ? "" : ", which replaced their old one"}.</p>
          <p className="mt-1 text-white/70">Share it privately. It is shown here only until you leave this page.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 break-all bg-[#1c1714] px-3 py-2 text-sm">{created.password}</code>
            <button type="button" aria-label="Copy password" onClick={() => { void navigator.clipboard.writeText(created.password).then(() => toast.success("Copied"), () => toast.error("Copy is blocked here")); }} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20"><PiCopy size={16} /></button>
            <button type="button" onClick={() => setCreated(null)} className="min-h-11 shrink-0 px-3 text-sm text-white/70 hover:text-white">Done</button>
          </div>
        </div>
      )}

      <section aria-labelledby="people-heading" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="people-heading" className="text-lg">
            People <span className="text-sm font-normal text-white/60 tabular-nums">{counts.active} active{counts.off ? ` · ${counts.off} turned off` : ""}</span>
          </h2>
          {members.length > 6 && (
            <label className="relative w-full sm:w-64">
              <span className="sr-only">Find a person</span>
              <PiMagnifyingGlass size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/55" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find by name, email or role" className={`${field} pl-9`} />
            </label>
          )}
        </div>
        <ul className="mt-3 divide-y divide-white/10 border border-white/10 bg-[#251e1a]">
          {visible.map((member) => {
            const self = member.email === me;
            const group = groups.find((item) => item.id === member.groupId);
            return (
              <li key={member.email} className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 ${member.active ? "" : "opacity-75"}`}>
                <Avatar person={{ email: member.email, name: member.name || member.email, avatarUrl: member.avatarUrl }} size={38} ring={false} />
                <div className="min-w-0 flex-1 basis-52">
                  <p className="truncate text-[15px] font-medium">{member.name || member.email}{self && <span className="font-normal text-white/60"> (you)</span>}</p>
                  {member.name && <p className="truncate text-sm text-white/60">{member.email}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`${CHIP} ${member.role === "super_admin" || member.role === "admin" ? "border-[#a8323c]/60 text-[#e8b4b7]" : "border-white/20 text-white/80"}`}>
                    {member.role === "super_admin" && <PiShieldCheck size={13} aria-hidden="true" />}{roleLabel(member.role)}
                  </span>
                  {member.owner && <span className={`${CHIP} border-[#d1b97e]/50 text-[#e8dcbf]`} title="Listed in ADMIN_EMAILS in the hosting settings"><PiLockSimple size={12} aria-hidden="true" /> Founding owner</span>}
                  {group && <span className={`${CHIP} border-[#b9a8ff]/40 text-[#cfc4ff]`} title={`Access: ${permissionLabels(group.permissions).join(", ") || "To-dos and Shared only"}`}><PiUsersFour size={13} aria-hidden="true" /> {group.name}</span>}
                  {!member.active && <span className={`${CHIP} border-[#f0a08a]/50 text-[#f0a08a]`}>Turned off</span>}
                </div>
                <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
                  {!member.owner && !self && (
                    <button type="button" disabled={busy} onClick={() => setEditing({ member, role: member.role, groupId: member.groupId ?? "" })} className={`${SECONDARY} flex-1 sm:flex-none`}><PiPencilSimple size={14} aria-hidden="true" /> Access</button>
                  )}
                  {!self && (
                    <button type="button" disabled={busy} onClick={() => setResetting({ email: member.email, name: member.name || member.email, password: "" })} className={`${SECONDARY} flex-1 sm:flex-none`}><PiKey size={14} aria-hidden="true" /> Password</button>
                  )}
                </div>
              </li>
            );
          })}
          {visible.length === 0 && <li className="px-4 py-6 text-center text-sm text-white/60">Nobody matches “{query}”.</li>}
        </ul>
        <p className="mt-2 text-xs text-white/60">Founding owners are set in the hosting settings and always have full access. You can set their password here. Change your own on your Account page.</p>
      </section>

      {pending.length > 0 && (
        <section aria-labelledby="invited-heading" className="mt-8 border border-[#d1b97e]/40 bg-[#251e1a] p-4">
          <h2 id="invited-heading" className="text-base">Invited to edit, waiting for a login</h2>
          <p className="mt-1 text-sm text-white/65">Someone shared an item with these people. Add them as a Guest with a password and they can open only what was shared.</p>
          <ul className="mt-2 divide-y divide-white/10">
            {pending.map((person) => (
              <li key={person.email} className="flex flex-wrap items-center gap-3 py-2">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block truncate text-sm">{person.email}</span>
                  <span className="block truncate text-xs text-white/60">{person.titles.join(", ")}</span>
                </span>
                <button type="button" disabled={busy} onClick={() => openAdd(person.email, "guest")} className={SECONDARY}>Add as guest</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10" aria-labelledby="groups-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="groups-heading" className="text-xl">Groups</h2>
            <p className="mt-1 text-sm text-white/65">A custom set of modules, for example “Viewings” with only Leads and WhatsApp. People in a group get exactly its modules.</p>
          </div>
          <button type="button" onClick={() => setEditingGroup({ name: "", description: "", permissions: [] })} className={SECONDARY}><PiPlus size={14} aria-hidden="true" /> New group</button>
        </div>
        {groups.length === 0 ? (
          <p className="mt-4 border border-dashed border-white/15 px-6 py-8 text-center text-sm text-white/60">No custom groups yet.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {groups.map((group) => (
              <li key={group.id} className="border border-white/10 bg-[#251e1a] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium"><PiUsersFour size={16} aria-hidden="true" className="text-[#b9a8ff]" />{group.name}</p>
                    {group.description && <p className="mt-1 text-sm text-white/60">{group.description}</p>}
                  </div>
                  <span className="shrink-0 text-xs text-white/60 tabular-nums">{group.members} {group.members === 1 ? "person" : "people"}</span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {group.permissions.length ? permissionLabels(group.permissions).map((label) => <li key={label} className="border border-white/15 px-2 py-0.5 text-xs text-white/80">{label}</li>) : <li className="text-xs text-white/60">To-dos and Shared only</li>}
                </ul>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => setEditingGroup({ id: group.id, name: group.name, description: group.description, permissions: group.permissions })} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-[#e8b4b7]"><PiPencilSimple size={14} /> Edit</button>
                  <button type="button" onClick={async () => { if (await confirmDialog({ title: `Delete “${group.name}”?`, body: group.members ? `${group.members} people go back to their roles.` : "Nobody is in it.", confirmLabel: "Delete", danger: true })) run(() => deleteGroup(group.id), undefined, "Group deleted"); }} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-[#f0a08a]"><PiTrash size={14} /> Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="mt-10 border border-white/10 bg-[#251e1a]">
        <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-medium">What each role can use</summary>
        <dl className="grid gap-x-6 gap-y-3 border-t border-white/10 p-4 sm:grid-cols-2">
          {ROLES.map((role) => (
            <div key={role.id}>
              <dt className="text-sm font-medium">{role.label}</dt>
              <dd className="mt-0.5 text-sm leading-relaxed text-white/65">{role.summary}</dd>
            </div>
          ))}
        </dl>
      </details>

      {adding && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setAdding(false); }}
          title="Add someone"
          description="They sign in with their email and the password you set here."
          footer={
            <button
              type="submit"
              form="add-staff"
              disabled={busy || !form.email.trim() || Boolean(passwordProblem(form.password))}
              className={`${PRIMARY} w-full`}
            >
              {busy ? "Adding…" : "Add to the team"}
            </button>
          }
        >
          <form
            id="add-staff"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const email = form.email.trim().toLowerCase();
              const problem = passwordProblem(form.password);
              if (problem) { toast.error(problem); return; }
              const { password, groupId } = form;
              run(async () => {
                const added = await addStaff(form.email, form.name, form.role, password);
                if (added.ok && groupId) {
                  const grouped = await setStaffGroup(email, groupId);
                  if (!grouped.ok) toast.error(`Added, but not to the group: ${grouped.error}`);
                }
                return added;
              }, (newLogin) => {
                setCreated({ email, password, newLogin: newLogin !== false });
                setAdding(false);
              }, "Added to the team");
            }}
          >
            <label className={LABEL}>Email<input required type="email" autoComplete="off" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={`${field} mt-1.5`} /></label>
            <label className={LABEL}>Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Optional" className={`${field} mt-1.5`} /></label>
            <div className={LABEL}>Role<div className="mt-1.5"><Select value={form.role} onChange={(role) => setForm({ ...form, role: role as StaffRole })} options={roleOptions} label="Role" /></div></div>
            <div className={LABEL}>Group<div className="mt-1.5"><Select value={form.groupId} onChange={(groupId) => setForm({ ...form, groupId })} options={groupOptions} label="Group" /></div></div>
            <PasswordField value={form.password} onChange={(password) => setForm({ ...form, password })} />
          </form>
        </Sheet>
      )}

      {editing && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          title={`Access for ${editing.member.name || editing.member.email}`}
          description="Changes apply at their next click. Nobody can change their own access."
          footer={<button type="button" disabled={busy || (editing.role === editing.member.role && editing.groupId === (editing.member.groupId ?? ""))} onClick={() => saveEdit(editing)} className={`${PRIMARY} w-full`}>{busy ? "Saving…" : "Save access"}</button>}
        >
          <div className="grid gap-5">
            <div className={LABEL}>
              Role
              <div className="mt-1.5">
                <Select
                  value={editing.role}
                  onChange={(role) => setEditing({ ...editing, role: role as StaffRole })}
                  // A super admin stays listed for an admin looking at one, so the current value shows; choosing it is refused.
                  options={roleOptions.some((option) => option.value === editing.member.role) ? roleOptions : [{ value: editing.member.role, label: roleLabel(editing.member.role), hint: "Only a super admin can give this role" }, ...roleOptions]}
                  label="Role"
                />
              </div>
            </div>
            <div className={LABEL}>
              Group
              <div className="mt-1.5"><Select value={editing.groupId} onChange={(groupId) => setEditing({ ...editing, groupId })} options={groupOptions} label="Group" /></div>
              {editing.groupId && <p className="mt-1.5 text-xs font-normal text-white/65">The group’s modules replace the role’s, and groups never include Team.</p>}
            </div>
            <div className="grid gap-2 border-t border-white/10 pt-4">
              <p className={LABEL}>Sign-in</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { const { member } = editing; run(() => setStaffActive(member.email, !member.active), () => setEditing(null), member.active ? "Turned off" : "Turned back on"); }}
                  className={SECONDARY}
                >
                  {editing.member.active ? "Turn off sign-in" : "Turn sign-in back on"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const { member } = editing;
                    if (await confirmDialog({ title: "Remove from the team?", body: `${member.email} loses access straight away.`, confirmLabel: "Remove", danger: true })) run(() => removeStaff(member.email), () => setEditing(null), "Removed");
                  }}
                  className={`${SECONDARY} border-[#f0a08a]/40 text-[#f0a08a] hover:border-[#f0a08a]/70 hover:text-[#f0a08a]`}
                >
                  <PiTrash size={14} aria-hidden="true" /> Remove
                </button>
              </div>
              <p className="text-xs text-white/60">Turning off keeps their history and lets you turn them back on later.</p>
            </div>
          </div>
        </Sheet>
      )}

      {editingGroup && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setEditingGroup(null); }}
          title={editingGroup.id ? "Edit group" : "New group"}
          description="Choose the modules people in this group can open. Shared, Notifications and their Account are always available."
          footer={<button type="button" disabled={busy || !editingGroup.name.trim()} onClick={() => run(() => saveGroup(editingGroup), () => setEditingGroup(null), editingGroup.id ? "Group saved" : "Group created")} className={`${PRIMARY} w-full`}>{busy ? "Saving…" : "Save group"}</button>}
        >
          <div className="grid gap-4">
            <label className={LABEL}>Name<input value={editingGroup.name} onChange={(event) => setEditingGroup({ ...editingGroup, name: event.target.value })} placeholder="For example Viewings" className={`${field} mt-1.5`} /></label>
            <label className={LABEL}>What it is for<input value={editingGroup.description} onChange={(event) => setEditingGroup({ ...editingGroup, description: event.target.value })} placeholder="Optional" className={`${field} mt-1.5`} /></label>
            <fieldset>
              <legend className={`${LABEL} mb-2`}>Modules</legend>
              <ul className="grid gap-1.5">
                {GROUP_PERMISSIONS.map((permission) => {
                  if (permission.levels) {
                    const levelled = permission.id as LevelledModule;
                    const current = levelOf({ role: "guest", permissions: editingGroup.permissions }, levelled);
                    const choose = (level: Level | null) => setEditingGroup({ ...editingGroup, permissions: [...editingGroup.permissions.filter((id) => id !== levelled && !id.startsWith(`${levelled}:`)), ...(level ? grant(levelled, level) : [])] });
                    return (
                      <li key={permission.id} className={`border px-3 py-3 transition-colors ${current ? "border-[#a8323c] bg-[#82000d]/15" : "border-white/12"}`}>
                        <span className="block text-sm">{permission.label}</span>
                        <span className="block text-xs text-white/65">{current ? permission.levels[current] : permission.summary}</span>
                        <div role="radiogroup" aria-label={`${permission.label} access`} className="mt-2 grid grid-cols-4 border border-white/15">
                          {([null, "view", "edit", "manage"] as const).map((level) => (
                            <button key={level ?? "none"} type="button" role="radio" aria-checked={current === level} onClick={() => choose(level)} className={`min-h-10 text-sm transition-colors ${current === level ? "bg-[#82000d] text-[#faf8f4]" : "text-white/70 hover:text-white"}`}>
                              {level ? LEVEL_LABELS[level] : "None"}
                            </button>
                          ))}
                        </div>
                      </li>
                    );
                  }
                  const on = editingGroup.permissions.includes(permission.id);
                  return (
                    <li key={permission.id}>
                      <label className={`flex min-h-14 cursor-pointer items-center gap-3 border px-3 transition-colors ${on ? "border-[#a8323c] bg-[#82000d]/15" : "border-white/12"}`}>
                        <input type="checkbox" checked={on} onChange={() => setEditingGroup({ ...editingGroup, permissions: on ? editingGroup.permissions.filter((id) => id !== permission.id) : [...editingGroup.permissions, permission.id] })} className="h-4 w-4 accent-[#a8323c]" />
                        <span><span className="block text-sm">{permission.label}</span><span className="block text-xs text-white/65">{permission.summary}</span></span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </div>
        </Sheet>
      )}

      {resetting && (
        <Sheet
          open
          onOpenChange={(open) => { if (!open) setResetting(null); }}
          title="Set a new password"
          description={`For ${resetting.name}. They are signed out everywhere and use this password from now on.`}
          footer={<button type="button" disabled={busy || Boolean(passwordProblem(resetting.password))} onClick={() => { const { email, password } = resetting; run(() => setStaffPassword(email, password), (newLogin) => { setResetting(null); setCreated({ email, password, newLogin: Boolean(newLogin) }); }, "Password changed"); }} className={`${PRIMARY} w-full`}>{busy ? "Saving…" : "Save password"}</button>}
        >
          <PasswordField value={resetting.password} onChange={(password) => setResetting({ ...resetting, password })} label="New password" autoFocus />
        </Sheet>
      )}
    </div>
  );
}
