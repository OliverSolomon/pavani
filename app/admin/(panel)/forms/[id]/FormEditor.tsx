"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import QRCode from "qrcode";
import { PiArrowDown, PiArrowLeft, PiArrowSquareOut, PiArrowUp, PiCopy, PiDownloadSimple, PiPlus, PiStar, PiTrash, PiUserPlus, PiWhatsappLogo, PiX } from "react-icons/pi";
import { Avatar } from "@/components/admin/Avatars";
import { confirmDialog, useUnsavedLinkGuard } from "@/components/admin/Dialogs";
import { PeoplePicker, PropertyPicker, type PersonOption } from "@/components/admin/Pickers";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import {
  CURRENCIES,
  DEFAULT_CURRENCIES,
  FORM_STATUS_LABEL,
  QUESTION_TYPES,
  RESPONSE_STATUS_LABEL,
  answerText,
  canHoldContact,
  hasOptions,
  newId,
  responsesCsv,
  summarise,
  type Answers,
  type FormSettings,
  type FormStatus,
  type Question,
  type ResponseStatus,
} from "@/lib/forms";

interface FormRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: FormStatus;
  questions: Question[];
  settings: FormSettings;
  property_slug: string | null;
  property_title: string | null;
}
interface ResponseRow {
  id: string;
  answers: Answers;
  name: string | null;
  email: string | null;
  phone: string | null;
  score: string | null;
  status: ResponseStatus;
  lead_id: string | null;
  note: string | null;
  source: string | null;
  created_at: string;
}
type Tab = "build" | "responses" | "share";
type Filter = "all" | ResponseStatus;

const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none transition-colors placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm";
const LABEL = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";
const PANEL = "border border-white/10 bg-[#251e1a]";
const BUTTON = "press inline-flex min-h-11 items-center justify-center gap-2 border px-4 text-[10px] font-bold uppercase tracking-[0.14em] transition-colors disabled:opacity-40";
const PRIMARY = `${BUTTON} border-[#82000d] bg-[#82000d] text-[#faf8f4] hover:bg-[#9a1420]`;
const QUIET = `${BUTTON} border-white/20 hover:border-white/40`;
const ROLE_OPTIONS = [
  { value: "", label: "Not contact info" },
  { value: "name", label: "Their name" },
  { value: "email", label: "Their email" },
  { value: "phone", label: "Their phone" },
];
const when = (iso: string, style: "short" | "full" = "short") =>
  new Date(iso).toLocaleString("en-GB", style === "full" ? { dateStyle: "full", timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" });
const who = (row: ResponseRow) => row.name || row.email || row.phone || "Anonymous";

async function post(body: object) {
  const response = await fetch("/api/admin/forms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "That did not work.");
  return data;
}

export default function FormEditor({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState<FormRow | null>(null);
  const [saved, setSaved] = useState("");
  const [responses, setResponses] = useState<ResponseRow[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [tab, setTab] = useState<Tab>(params.get("response") ? "responses" : "build");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(params.get("response"));
  const [qr, setQr] = useState("");
  const [origin, setOrigin] = useState("");
  const [choosingPeople, setChoosingPeople] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/admin/forms?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    if (!response.ok) {
      toast.error("That form was not found.");
      router.push("/admin/forms");
      return;
    }
    const data = await response.json();
    const next: FormRow = { ...data.form, settings: { notify: [], ...data.form.settings } };
    setForm(next);
    setSaved(JSON.stringify(next));
    setResponses(data.responses);
    setPeople(data.people ?? []);
  }, [id, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setOrigin(window.location.origin);
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  // The link and QR follow the saved link name, never an unsaved edit.
  const savedSlug = useMemo(() => (saved ? (JSON.parse(saved) as FormRow).slug : ""), [saved]);
  const link = savedSlug && origin ? `${origin}/forms/${savedSlug}` : "";
  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(`${link}?src=qr`, { margin: 2, width: 640, errorCorrectionLevel: "M", color: { dark: "#1c1714", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [link]);

  const dirty = form ? JSON.stringify(form) !== saved : false;
  useUnsavedLinkGuard(dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const summary = useMemo(() => (form ? summarise(form.questions, responses) : []), [form, responses]);
  const counts = useMemo(() => {
    const result: Record<Filter, number> = { all: responses.length, new: 0, reviewed: 0, actioned: 0, archived: 0 };
    for (const row of responses) result[row.status] += 1;
    return result;
  }, [responses]);
  const shown = filter === "all" ? responses.filter((row) => row.status !== "archived") : responses.filter((row) => row.status === filter);
  const open = responses.find((row) => row.id === openId) ?? null;
  const average = useMemo(() => {
    const scores = responses.filter((row) => row.status !== "archived" && row.score !== null).map((row) => Number(row.score));
    return scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null;
  }, [responses]);

  if (!form) return <div className="h-40 animate-pulse bg-white/[0.04]" />;

  const set = (patch: Partial<FormRow>) => setForm({ ...form, ...patch });
  const setSettings = (patch: Partial<FormSettings>) => set({ settings: { ...form.settings, ...patch } });
  const setQuestion = (index: number, patch: Partial<Question>) => set({ questions: form.questions.map((question, position) => (position === index ? { ...question, ...patch } : question)) });
  const move = (index: number, delta: number) => {
    const list = [...form.questions];
    const [item] = list.splice(index, 1);
    list.splice(index + delta, 0, item);
    set({ questions: list });
  };
  const changeType = (index: number, type: Question["type"]) => {
    const question = form.questions[index];
    setQuestion(index, {
      type,
      options: hasOptions(type) ? (question.options?.length && hasOptions(question.type) ? question.options : ["Option 1", "Option 2"]) : type === "money" ? DEFAULT_CURRENCIES : undefined,
      role: canHoldContact(type) ? question.role : undefined,
      required: type === "section" ? undefined : question.required,
    });
  };
  const setRole = (index: number, role: Question["role"]) =>
    // A contact role belongs to one question: picking it here clears it elsewhere.
    set({ questions: form.questions.map((question, position) => (position === index ? { ...question, role } : role && question.role === role ? { ...question, role: undefined } : question)) });

  async function save(status: FormStatus = form!.status) {
    setBusy(true);
    try {
      const data = await post({ op: "save", ...form, status });
      const next: FormRow = { ...form!, status, slug: data.slug, questions: data.questions, settings: data.settings };
      setForm(next);
      setSaved(JSON.stringify(next));
      toast.success(status === "open" && form!.status !== "open" ? "The form is live" : status === "closed" && form!.status !== "closed" ? "The form is closed" : "Saved");
      if (status === "open" && form!.status !== "open") setTab("share");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function updateResponse(row: ResponseRow, patch: { status?: ResponseStatus; note?: string; delete?: boolean }) {
    try {
      await post({ op: "response", id: row.id, ...patch });
      if (patch.delete) {
        setResponses((list) => list.filter((item) => item.id !== row.id));
        setOpenId(null);
        toast.success("Response deleted");
        return;
      }
      setResponses((list) => list.map((item) => (item.id === row.id ? { ...item, ...patch } : item)));
      if (patch.note !== undefined) toast.success("Note saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  async function makeLead(row: ResponseRow) {
    try {
      const { leadId, ref } = await post({ op: "lead", id: row.id });
      setResponses((list) => list.map((item) => (item.id === row.id ? { ...item, lead_id: leadId, status: "actioned" } : item)));
      toast.success(ref ? `Lead ${ref} created` : "Lead created", { action: { label: "Open", onClick: () => router.push(`/admin/leads/${leadId}`) } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The lead could not be created.");
    }
  }

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([responsesCsv(form!.questions, responses)], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${form!.slug}-responses-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Link copied");
    } catch {
      toast.error("Copy did not work. Press and hold the link to copy it.");
    }
  }

  const chosen = people.filter((person) => form.settings.notify?.includes(person.email));
  const whatsappText = `${form.title}${form.description ? `\n${form.description.split("\n")[0]}` : ""}\n\n${link}?src=whatsapp`;

  return (
    <div className="max-w-4xl pb-28 lg:pb-24">
      <Link href="/admin/forms" className="inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#cea8aa]"><PiArrowLeft size={13} aria-hidden="true" /> Forms</Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words font-serif text-3xl">{form.title || "Untitled form"}</h1>
        <span className={`border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] ${form.status === "open" ? "border-[#7fd0a0]/50 text-[#9fe0b8]" : form.status === "draft" ? "border-[#d1b97e]/50 text-[#d1b97e]" : "border-white/20 text-white/55"}`}>
          {FORM_STATUS_LABEL[form.status]}{dirty ? " · unsaved" : ""}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-3 border border-white/15" role="tablist" aria-label="Form sections">
        {(["build", "responses", "share"] as const).map((item) => (
          <button key={item} id={`tab-${item}`} role="tab" aria-selected={tab === item} aria-controls={`panel-${item}`} type="button" onClick={() => setTab(item)} className={`min-h-11 select-none px-1 text-xs transition-colors ${tab === item ? "bg-[#82000d] text-white" : "text-white/60 hover:text-white"}`}>
            {item === "build" ? "Build" : item === "share" ? "Share" : <>Responses <span className="tabular-nums">({responses.length})</span></>}
          </button>
        ))}
      </div>

      {tab === "build" && (
        <div id="panel-build" role="tabpanel" aria-labelledby="tab-build" className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className={`grid gap-4 p-4 sm:p-5 ${PANEL}`}>
            <div><label className={LABEL} htmlFor="f-title">Title</label><input id="f-title" value={form.title} maxLength={150} onChange={(event) => set({ title: event.target.value })} className={FIELD} /></div>
            <div><label className={LABEL} htmlFor="f-desc">Introduction</label><textarea id="f-desc" rows={3} maxLength={2000} value={form.description} onChange={(event) => set({ description: event.target.value })} className={`${FIELD} resize-y py-2.5`} /></div>
            <div>
              <span className={LABEL}>Property (optional)</span>
              <PropertyPicker value={form.property_slug ? { id: form.property_slug, title: form.property_title ?? form.property_slug } : null} onChange={(property) => set({ property_slug: property?.id ?? null, property_title: property?.title ?? null })} />
              <p className="mt-1.5 text-xs text-white/40">Shown above the title, and attached to leads made from this form.</p>
            </div>
          </div>

          {form.questions.length === 0 && <p className={`px-6 py-10 text-center text-sm text-white/50 ${PANEL}`}>No questions yet. Add the first one below.</p>}

          {form.questions.map((question, index) => {
            const isSection = question.type === "section";
            return (
              <div key={question.id} className={`border bg-[#251e1a] p-3 sm:p-4 ${isSection ? "border-[#a8323c]/40" : "border-white/10"}`}>
                <div className="flex items-start gap-2">
                  <span className="mt-3 hidden w-6 shrink-0 text-right text-xs tabular-nums text-white/35 sm:block">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <input value={question.label} maxLength={300} onChange={(event) => setQuestion(index, { label: event.target.value })} aria-label={isSection ? `Section ${index + 1} heading` : `Question ${index + 1}`} placeholder={isSection ? "Section heading" : "Question"} className={`${FIELD} ${isSection ? "font-serif sm:!text-lg" : ""}`} />
                    <div className="mt-2 grid gap-2 sm:flex sm:flex-wrap sm:items-center">
                      <div className="sm:w-52"><Select value={question.type} onChange={(type) => changeType(index, type as Question["type"])} options={QUESTION_TYPES} label="Answer type" /></div>
                      {canHoldContact(question.type) && <div className="sm:w-44"><Select value={question.role ?? ""} onChange={(role) => setRole(index, (role || undefined) as Question["role"])} options={ROLE_OPTIONS} label="Contact field" /></div>}
                      {!isSection && (
                        <label className="flex min-h-11 cursor-pointer select-none items-center gap-2 text-xs text-white/70">
                          <input type="checkbox" checked={Boolean(question.required)} onChange={(event) => setQuestion(index, { required: event.target.checked })} className="h-4 w-4 accent-[#82000d]" /> Required
                        </label>
                      )}
                    </div>
                    {!isSection && <input value={question.help ?? ""} maxLength={300} onChange={(event) => setQuestion(index, { help: event.target.value || undefined })} aria-label={`Help text for question ${index + 1}`} placeholder="Help text (optional)" className={`${FIELD} mt-2 !min-h-10 text-white/75`} />}
                    {hasOptions(question.type) && (
                      <ul className="mt-3 grid gap-1.5">
                        {(question.options ?? []).map((option, position) => (
                          <li key={position} className="flex items-center gap-2">
                            <span className={`h-3.5 w-3.5 shrink-0 border border-white/30 ${question.type === "choice" ? "rounded-full" : ""}`} aria-hidden="true" />
                            <input value={option} maxLength={120} onChange={(event) => setQuestion(index, { options: question.options!.map((item, at) => (at === position ? event.target.value : item)) })} aria-label={`Option ${position + 1}`} className={`${FIELD} !min-h-10`} />
                            <button type="button" aria-label={`Remove option ${position + 1}`} onClick={() => setQuestion(index, { options: question.options!.filter((_, at) => at !== position) })} className="press flex h-10 w-10 shrink-0 items-center justify-center text-white/45 hover:text-white"><PiX size={13} /></button>
                          </li>
                        ))}
                        <li><button type="button" onClick={() => setQuestion(index, { options: [...(question.options ?? []), `Option ${(question.options?.length ?? 0) + 1}`] })} className="min-h-10 text-xs text-[#cea8aa]">+ Add option</button></li>
                      </ul>
                    )}
                    {question.type === "money" && (
                      <fieldset className="mt-3">
                        <legend className="mb-1.5 text-xs text-white/50">Currencies offered (the first is the default)</legend>
                        <div className="flex flex-wrap gap-1.5">
                          {CURRENCIES.map((code) => {
                            const list = question.options?.length ? question.options : DEFAULT_CURRENCIES;
                            const on = list.includes(code);
                            return (
                              <button key={code} type="button" aria-pressed={on} disabled={on && list.length === 1} onClick={() => setQuestion(index, { options: on ? list.filter((item) => item !== code) : [...list, code] })} className={`press min-h-10 min-w-14 border px-3 text-xs transition-colors ${on ? "border-[#a8323c] bg-[#82000d]/30 text-white" : "border-white/15 text-white/55"}`}>{code}</button>
                            );
                          })}
                        </div>
                      </fieldset>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col">
                    <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} className="press flex h-10 w-10 items-center justify-center text-white/50 hover:text-white disabled:opacity-25"><PiArrowUp size={14} /></button>
                    <button type="button" aria-label="Move down" disabled={index === form.questions.length - 1} onClick={() => move(index, 1)} className="press flex h-10 w-10 items-center justify-center text-white/50 hover:text-white disabled:opacity-25"><PiArrowDown size={14} /></button>
                    <button type="button" aria-label="Delete question" onClick={() => set({ questions: form.questions.filter((_, position) => position !== index) })} className="press flex h-10 w-10 items-center justify-center text-[#f0a08a]/80 hover:text-[#f0a08a]"><PiTrash size={14} /></button>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => set({ questions: [...form.questions, { id: newId(), type: "short", label: "", required: false }] })} className={QUIET}><PiPlus size={14} aria-hidden="true" /> Question</button>
            <button type="button" onClick={() => set({ questions: [...form.questions, { id: newId(), type: "section", label: "New section" }] })} className={`${QUIET} border-white/12 text-white/60`}><PiPlus size={14} aria-hidden="true" /> Section</button>
          </div>

          <div className={`grid gap-4 p-4 sm:p-5 ${PANEL}`}>
            <div><label className={LABEL} htmlFor="f-confirm">Thank-you message</label><input id="f-confirm" value={form.settings.confirmation ?? ""} maxLength={500} onChange={(event) => setSettings({ confirmation: event.target.value })} placeholder="Thank you. Your answers have been sent." className={FIELD} /></div>
            <label className="flex min-h-11 cursor-pointer select-none items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.settings.leadCapture)} onChange={(event) => setSettings({ leadCapture: event.target.checked })} className="h-4 w-4 accent-[#82000d]" /> Offer “Make a lead” on responses</label>
            <div>
              <span className={LABEL}>Who hears about each response</span>
              <div className="flex flex-wrap items-center gap-3">
                {chosen.length ? (
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    {chosen.map((person) => (
                      <span key={person.email} className="inline-flex min-h-9 items-center gap-2 border border-white/12 py-1 pl-1 pr-2.5 text-xs"><Avatar person={person} size={24} ring={false} /> {person.name}</span>
                    ))}
                  </span>
                ) : (
                  <span className="text-sm text-white/60">Everyone with Leads access</span>
                )}
                <button type="button" onClick={() => setChoosingPeople(true)} className="min-h-10 text-xs text-[#cea8aa]">{chosen.length ? "Change" : "Choose people"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "responses" && (
        <div id="panel-responses" role="tabpanel" aria-labelledby="tab-responses" className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5">
          {responses.length === 0 ? (
            <div className={`px-6 py-12 text-center text-sm text-white/55 ${PANEL}`}>
              <p>No responses yet.</p>
              <button type="button" onClick={() => setTab("share")} className="mt-3 min-h-10 text-xs text-[#cea8aa]">Share the form</button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <dl className="flex gap-6">
                  <div><dt className={LABEL}>Responses</dt><dd className="font-serif text-3xl tabular-nums">{responses.length}</dd></div>
                  {average !== null && <div><dt className={LABEL}>Average score</dt><dd className="flex items-baseline gap-1 font-serif text-3xl tabular-nums text-[#d1b97e]">{average.toFixed(1)}<span className="font-sans text-xs text-white/45">/ 5</span></dd></div>}
                </dl>
                <button type="button" onClick={exportCsv} className={QUIET}><PiDownloadSimple size={14} aria-hidden="true" /> Export CSV</button>
              </div>

              {summary.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {summary.map(({ question, average: mean, count, counts: bars }) => {
                    const top = Math.max(1, ...bars.map(([, value]) => value));
                    return (
                      <div key={question.id} className={`min-w-0 p-4 ${PANEL}`}>
                        <p className="break-words text-sm">{question.label}</p>
                        {mean !== null && (
                          <p className="mt-2 flex items-baseline gap-2"><span className="font-serif text-3xl tabular-nums">{mean.toFixed(1)}</span><span className="text-xs text-white/45">/ {question.type === "rating" ? 5 : 10} · {count} {count === 1 ? "answer" : "answers"}</span></p>
                        )}
                        {mean === null && <p className="mt-1 text-xs text-white/45">{count} {count === 1 ? "answer" : "answers"}</p>}
                        <ul className="mt-3 grid gap-1.5">
                          {(question.type === "scale" ? bars : bars.slice(0, 8)).map(([label, value]) => (
                            <li key={label} className="text-xs">
                              <div className="flex justify-between gap-2"><span className="min-w-0 truncate text-white/75">{question.type === "rating" ? `${label} ★` : label}</span><span className="tabular-nums text-white/45">{value}</span></div>
                              <div className="mt-1 h-1 bg-white/10"><div className="h-full bg-[#a8323c]" style={{ width: `${(value / top) * 100}%` }} /></div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-1.5 overflow-x-auto overscroll-x-contain pb-1" role="group" aria-label="Show responses">
                {(["all", "new", "reviewed", "actioned", "archived"] as const).map((item) => (
                  <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={`press min-h-10 shrink-0 select-none border px-3 text-xs transition-colors ${filter === item ? "border-[#a8323c] bg-[#82000d]/30 text-white" : "border-white/15 text-white/60"}`}>
                    {item === "all" ? "Open" : RESPONSE_STATUS_LABEL[item]} <span className="tabular-nums text-white/45">{item === "all" ? counts.all - counts.archived : counts[item]}</span>
                  </button>
                ))}
              </div>

              {shown.length === 0 ? (
                <p className={`px-6 py-8 text-center text-sm text-white/50 ${PANEL}`}>Nothing here.</p>
              ) : (
                <ul className={`divide-y divide-white/[0.06] ${PANEL}`}>
                  {shown.map((row) => (
                    <li key={row.id}>
                      <button type="button" onClick={() => setOpenId(row.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.03]">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${row.status === "new" ? "bg-[#cea8aa]" : "bg-white/20"}`} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{who(row)}</span>
                          <span className="block truncate text-xs text-white/45">{when(row.created_at)} · {RESPONSE_STATUS_LABEL[row.status]}{row.lead_id ? " · Lead" : ""}{row.note ? " · Note" : ""}</span>
                        </span>
                        {row.score !== null && <span className="flex shrink-0 items-center gap-1 text-sm tabular-nums text-[#d1b97e]"><PiStar size={13} aria-hidden="true" />{Number(row.score).toFixed(1)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {tab === "share" && (
        <div id="panel-share" role="tabpanel" aria-labelledby="tab-share" className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className={`grid min-w-0 content-start gap-4 p-4 sm:p-5 ${PANEL}`}>
            {form.status !== "open" && (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#d1b97e]/40 bg-[#d1b97e]/10 p-3 text-sm text-[#e8dcbf]">
                <span>{form.status === "closed" ? "The form is closed. Visitors see a closed notice." : "The form is a draft. The link shows “not found” until it goes live."}</span>
                <button type="button" disabled={busy} onClick={() => void save("open")} className={`${PRIMARY} min-h-10`}>{form.status === "closed" ? "Reopen" : "Go live"}</button>
              </div>
            )}
            <div>
              <span className={LABEL}>Link</span>
              <div className="flex gap-2">
                <input readOnly value={link} aria-label="Form link" onFocus={(event) => event.target.select()} className={`${FIELD} text-white/80`} />
                <button type="button" aria-label="Copy link" onClick={() => void copy(link)} className="press flex h-11 w-11 shrink-0 items-center justify-center border border-white/20 hover:border-white/40"><PiCopy size={16} /></button>
                <a href={link} target="_blank" rel="noopener noreferrer" aria-label="Open the form" className="press flex h-11 w-11 shrink-0 items-center justify-center border border-white/20 hover:border-white/40"><PiArrowSquareOut size={16} /></a>
              </div>
            </div>
            <div>
              <label className={LABEL} htmlFor="f-slug">Link name</label>
              <div className="flex min-w-0 items-center border border-white/15 focus-within:border-[#a8323c]">
                <span className="shrink-0 pl-3 text-sm text-white/40">/forms/</span>
                <input id="f-slug" value={form.slug} maxLength={80} autoCapitalize="none" spellCheck={false} onChange={(event) => set({ slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-") })} className="min-h-11 w-full min-w-0 bg-transparent pr-3 text-base outline-none sm:text-sm" />
              </div>
              <p className="mt-1.5 text-xs text-white/40">{form.slug !== savedSlug ? "Save to use the new link. The old link stops working." : "Short and readable, for example westlands-viewing."}</p>
            </div>
            <a href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`} target="_blank" rel="noopener noreferrer" aria-disabled={!link} className={`${BUTTON} border-[#25d366] bg-[#25d366] text-[#06321b] hover:bg-[#1ec15b]`}><PiWhatsappLogo size={16} aria-hidden="true" /> Send on WhatsApp</a>
          </div>
          {qr && (
            <div className={`flex flex-col items-center gap-3 p-4 ${PANEL}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL */}
              <img src={qr} alt={`QR code for ${form.title}`} className="h-48 w-48 bg-white" />
              <a href={qr} download={`${savedSlug}-qr.png`} className="inline-flex min-h-10 items-center gap-1.5 text-xs text-[#cea8aa]"><PiDownloadSimple size={13} aria-hidden="true" /> Download QR for print</a>
            </div>
          )}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-white/10 bg-[#1c1714]/95 px-4 py-3 backdrop-blur-md lg:bottom-0 lg:left-60">
        <div className="mx-auto flex max-w-4xl items-center gap-2">
          <button
            type="button"
            aria-label="Delete form"
            onClick={async () => {
              if (!(await confirmDialog({ title: "Delete this form?", body: responses.length ? `Its ${responses.length} ${responses.length === 1 ? "response is" : "responses are"} deleted too. Leads already made stay.` : "This cannot be undone.", confirmLabel: "Delete", danger: true }))) return;
              try {
                await post({ op: "delete", id });
                setSaved(JSON.stringify(form));
                router.push("/admin/forms");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "The form could not be deleted.");
              }
            }}
            className={`${BUTTON} border-[#f0a08a]/40 px-3 text-[#f0a08a]`}
          >
            <PiTrash size={15} aria-hidden="true" /><span className="hidden sm:inline">Delete</span>
          </button>
          <span className="flex-1" />
          {form.status === "open" && <button type="button" disabled={busy} onClick={() => void save("closed")} className={QUIET}>Close</button>}
          <button type="button" disabled={busy || !dirty} onClick={() => void save()} className={QUIET}>Save</button>
          {form.status !== "open" && <button type="button" disabled={busy} onClick={() => void save("open")} className={`${PRIMARY} px-5`}>{form.status === "closed" ? "Reopen" : <>Save <span className="hidden sm:inline">and go live</span><span className="sm:hidden">· live</span></>}</button>}
        </div>
      </div>

      {choosingPeople && (
        <Sheet open onOpenChange={(next) => { if (!next) setChoosingPeople(false); }} title="Who hears about responses" description="Nobody chosen means everyone with Leads access."
          footer={<div className="flex gap-2"><button type="button" onClick={() => setSettings({ notify: [] })} className={`${QUIET} flex-1`}>Everyone with Leads</button><button type="button" onClick={() => setChoosingPeople(false)} className={`${PRIMARY} flex-1`}>Done</button></div>}
        >
          <PeoplePicker people={people} value={form.settings.notify ?? []} onChange={(notify) => setSettings({ notify })} />
        </Sheet>
      )}

      {open && (
        <Sheet open wide onOpenChange={(next) => { if (!next) setOpenId(null); }} title={who(open)} description={`${when(open.created_at, "full")}${open.source ? ` · via ${open.source}` : ""}`}
          footer={
            <div className="flex flex-wrap gap-2">
              {form.settings.leadCapture && !open.lead_id && (open.phone || open.email) && <button type="button" onClick={() => void makeLead(open)} className={`${PRIMARY} flex-1`}><PiUserPlus size={15} aria-hidden="true" /> Make a lead</button>}
              {open.lead_id && <Link href={`/admin/leads/${open.lead_id}`} className={`${QUIET} flex-1 border-[#a8323c] text-[#cea8aa]`}>Open lead</Link>}
              <div className="w-40"><Select value={open.status} onChange={(status) => void updateResponse(open, { status: status as ResponseStatus })} options={Object.entries(RESPONSE_STATUS_LABEL).map(([value, label]) => ({ value, label }))} label="Status" /></div>
              <button type="button" aria-label="Delete response" onClick={async () => { if (await confirmDialog({ title: "Delete this response?", body: "This cannot be undone.", confirmLabel: "Delete", danger: true })) void updateResponse(open, { delete: true }); }} className={`${BUTTON} border-[#f0a08a]/40 px-3 text-[#f0a08a]`}><PiTrash size={15} aria-hidden="true" /></button>
            </div>
          }
        >
          {(open.phone || open.email) && (
            <p className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {open.phone && <a href={`tel:${open.phone.replace(/[^\d+]/g, "")}`} className="text-[#cea8aa] underline-offset-4 hover:underline">{open.phone}</a>}
              {open.email && <a href={`mailto:${open.email}`} className="break-all text-[#cea8aa] underline-offset-4 hover:underline">{open.email}</a>}
            </p>
          )}
          <dl className="grid gap-4">
            {form.questions.filter((question) => question.type !== "section").map((question) => (
              <div key={question.id} className="min-w-0">
                <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/45">{question.label}</dt>
                <dd className={`mt-1 whitespace-pre-wrap break-words text-sm ${question.type === "rating" ? "text-[#d1b97e]" : ""}`}>{answerText(question, open.answers[question.id]) || <span className="text-white/30">No answer</span>}</dd>
              </div>
            ))}
          </dl>
          <label className={`${LABEL} mt-6`} htmlFor="r-note">Team note</label>
          <textarea key={open.id} id="r-note" rows={3} maxLength={2000} defaultValue={open.note ?? ""} placeholder="Only the team sees this" onBlur={(event) => { if (event.target.value.trim() !== (open.note ?? "")) void updateResponse(open, { note: event.target.value.trim() }); }} className={`${FIELD} resize-y py-2.5`} />
          {open.status === "new" && <button type="button" onClick={() => void updateResponse(open, { status: "reviewed" })} className="mt-3 min-h-10 text-xs text-[#cea8aa]">Mark as reviewed</button>}
        </Sheet>
      )}
    </div>
  );
}
