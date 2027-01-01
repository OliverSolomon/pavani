"use client";

import { useEffect, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
  PiArrowDown,
  PiArrowUp,
  PiArrowsOutSimple,
  PiCalendarBlank,
  PiCaretCircleDown,
  PiCaretLeft,
  PiCaretRight,
  PiCards,
  PiCheckSquare,
  PiCopy,
  PiCurrencyCircleDollar,
  PiDeviceMobile,
  PiDotsSixVertical,
  PiEnvelopeSimple,
  PiEye,
  PiGauge,
  PiHandWaving,
  PiHash,
  PiListNumbers,
  PiMonitor,
  PiPhone,
  PiPlus,
  PiRadioButton,
  PiStar,
  PiTextAlignLeft,
  PiTextH,
  PiTextT,
  PiTrash,
  PiX,
} from "react-icons/pi";
import Select from "@/components/admin/Select";
import type { ViewForm } from "@/components/forms/FormScreen";
import { CURRENCIES, DEFAULT_CURRENCIES, FORM_LAYOUTS, QUESTION_TYPES, canHoldContact, hasOptions, newId, type FormLayout, type Question, type QuestionType } from "@/lib/forms";
import { PREVIEW_FROM_BUILDER, PREVIEW_READY } from "@/lib/formPreview";

/* ------------------------------------------------------------ Shared bits */

export const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none transition-colors placeholder:text-white/30 focus:border-[#a8323c] sm:text-sm";
export const LABEL = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";
export const PANEL = "border border-white/10 bg-[#251e1a]";
const ICON_BUTTON = "press flex h-10 w-10 shrink-0 items-center justify-center text-white/55 transition-colors hover:text-white disabled:opacity-25";
const ROLE_OPTIONS = [
  { value: "", label: "Not contact info" },
  { value: "name", label: "Their name" },
  { value: "email", label: "Their email" },
  { value: "phone", label: "Their phone" },
];

export const TYPE_ICONS: Record<QuestionType, IconType> = {
  short: PiTextT,
  paragraph: PiTextAlignLeft,
  choice: PiRadioButton,
  checkbox: PiCheckSquare,
  dropdown: PiCaretCircleDown,
  rating: PiStar,
  scale: PiGauge,
  number: PiHash,
  money: PiCurrencyCircleDollar,
  date: PiCalendarBlank,
  email: PiEnvelopeSimple,
  phone: PiPhone,
  section: PiTextH,
};
const typeLabel = (type: QuestionType) => QUESTION_TYPES.find((item) => item.value === type)?.label ?? type;

/** Pure edits on the question list, shared by both editors. */
export const edit = {
  update: (list: Question[], index: number, patch: Partial<Question>) => list.map((question, at) => (at === index ? { ...question, ...patch } : question)),
  type(list: Question[], index: number, type: QuestionType) {
    const question = list[index];
    return edit.update(list, index, {
      type,
      options: hasOptions(type) ? (question.options?.length && hasOptions(question.type) ? question.options : ["Option 1", "Option 2"]) : type === "money" ? DEFAULT_CURRENCIES : undefined,
      role: canHoldContact(type) ? question.role : undefined,
      required: type === "section" ? undefined : question.required,
    });
  },
  /** A contact role belongs to one question: picking it here clears it elsewhere. */
  role: (list: Question[], index: number, role: Question["role"]) =>
    list.map((question, at) => (at === index ? { ...question, role } : role && question.role === role ? { ...question, role: undefined } : question)),
  move(list: Question[], from: number, to: number) {
    if (to < 0 || to >= list.length || from === to) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
  },
  duplicate: (list: Question[], index: number) => [...list.slice(0, index + 1), { ...list[index], id: newId(), role: undefined }, ...list.slice(index + 1)],
  remove: (list: Question[], index: number) => list.filter((_, at) => at !== index),
  create: (type: QuestionType): Question =>
    type === "section"
      ? { id: newId(), type, label: "New section" }
      : { id: newId(), type, label: "", required: false, ...(hasOptions(type) ? { options: ["Option 1", "Option 2"] } : type === "money" ? { options: DEFAULT_CURRENCIES } : {}) },
};

/** Two-way segmented control in the admin style. */
function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; icon?: IconType; hint?: string }[]; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex border border-white/15 p-0.5">
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <button key={option.value} type="button" title={option.hint} aria-pressed={value === option.value} onClick={() => onChange(option.value)} className={`press inline-flex min-h-10 select-none items-center gap-1.5 px-3 text-xs transition-colors ${value === option.value ? "bg-[#82000d] text-white" : "text-white/60 hover:text-white"}`}>
            {Icon && <Icon size={14} aria-hidden="true" />}{option.label}
          </button>
        );
      })}
    </div>
  );
}

export type EditMode = "cards" | "steps";
export type Device = "desktop" | "mobile";

/** The strip above the editor: what respondents see, how to edit, and the preview. */
export function ViewBar({ layout, onLayout, mode, onMode, device, onDevice, onPreview }: { layout: FormLayout; onLayout: (layout: FormLayout) => void; mode: EditMode; onMode: (mode: EditMode) => void; device: Device; onDevice: (device: Device) => void; onPreview: () => void }) {
  return (
    <div className={`flex flex-wrap items-end gap-x-5 gap-y-3 p-3 sm:p-4 ${PANEL}`}>
      <div>
        <span className={LABEL}>Respondents see</span>
        <Segmented label="Respondents see" value={layout} onChange={onLayout} options={FORM_LAYOUTS.map((item) => ({ value: item.value, label: item.label, hint: item.hint }))} />
      </div>
      <div>
        <span className={LABEL}>Edit as</span>
        <Segmented label="Edit as" value={mode} onChange={onMode} options={[{ value: "cards", label: "Cards", icon: PiCards, hint: "Every question as a card, like Google Forms" }, { value: "steps", label: "Steps", icon: PiListNumbers, hint: "One question at a time, like Typeform" }]} />
      </div>
      <div className="hidden xl:block">
        <span className={LABEL}>Preview on</span>
        <Segmented label="Preview on" value={device} onChange={onDevice} options={[{ value: "desktop", label: "Desktop", icon: PiMonitor }, { value: "mobile", label: "Phone", icon: PiDeviceMobile }]} />
      </div>
      <span className="flex-1" />
      <button type="button" onClick={onPreview} className="press inline-flex min-h-11 items-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] transition-colors hover:border-white/40"><PiEye size={15} aria-hidden="true" /> Preview</button>
    </div>
  );
}

/** Type, contact role and required: the settings every question has. */
function TypeRoleRequired({ question, onType, onRole, onRequired, stacked }: { question: Question; onType: (type: QuestionType) => void; onRole: (role: Question["role"]) => void; onRequired: (required: boolean) => void; stacked?: boolean }) {
  const isSection = question.type === "section";
  return (
    <div className={stacked ? "grid gap-3" : "grid gap-2 sm:flex sm:flex-wrap sm:items-center"}>
      <div className={stacked ? undefined : "sm:w-52"}>
        {stacked && <span className={LABEL}>Answer type</span>}
        <Select value={question.type} onChange={(type) => onType(type as QuestionType)} options={QUESTION_TYPES} label="Answer type" />
      </div>
      {canHoldContact(question.type) && (
        <div className={stacked ? undefined : "sm:w-44"}>
          {stacked && <span className={LABEL}>Contact field</span>}
          <Select value={question.role ?? ""} onChange={(role) => onRole((role || undefined) as Question["role"])} options={ROLE_OPTIONS} label="Contact field" />
        </div>
      )}
      {!isSection && (
        <label className="flex min-h-11 cursor-pointer select-none items-center gap-2 text-sm text-white/75">
          <input type="checkbox" checked={Boolean(question.required)} onChange={(event) => onRequired(event.target.checked)} className="h-4 w-4 accent-[#82000d]" /> Required
        </label>
      )}
    </div>
  );
}

function Currencies({ question, onChange }: { question: Question; onChange: (options: string[]) => void }) {
  const list = question.options?.length ? question.options : DEFAULT_CURRENCIES;
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs text-white/50">Currencies offered (the first is the default)</legend>
      <div className="flex flex-wrap gap-1.5">
        {CURRENCIES.map((code) => {
          const on = list.includes(code);
          return (
            <button key={code} type="button" aria-pressed={on} disabled={on && list.length === 1} onClick={() => onChange(on ? list.filter((item) => item !== code) : [...list, code])} className={`press min-h-10 min-w-14 border px-3 text-xs transition-colors ${on ? "border-[#a8323c] bg-[#82000d]/30 text-white" : "border-white/15 text-white/55"}`}>{code}</button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Editable option rows: radio dots for choices, squares for checkboxes, letters in the step canvas. */
function Options({ question, onChange, look = "dark" }: { question: Question; onChange: (options: string[]) => void; look?: "dark" | "light" }) {
  const options = question.options ?? [];
  const light = look === "light";
  const listRef = useRef<HTMLUListElement>(null);
  const add = () => {
    onChange([...options, `Option ${options.length + 1}`]);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLInputElement>("li:last-of-type input")?.select());
  };
  return (
    <ul ref={listRef} className="grid gap-1.5">
      {options.map((option, position) => (
        <li key={position} className="flex items-center gap-2">
          {light ? (
            <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center border border-[#82000D]/25 bg-white text-[11px] font-bold text-[#82000D]/70 ${question.type === "choice" ? "rounded-full" : ""}`}>{String.fromCharCode(65 + position)}</span>
          ) : (
            <span aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 border border-white/30 ${question.type === "choice" ? "rounded-full" : ""}`} />
          )}
          <input
            value={option}
            maxLength={120}
            onChange={(event) => onChange(options.map((item, at) => (at === position ? event.target.value : item)))}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }}
            aria-label={`Option ${position + 1}`}
            className={light ? "min-h-11 w-full min-w-0 border border-[#82000D]/15 bg-white px-3 text-base text-[#1C1714] outline-none focus:border-[#82000D] sm:text-[15px]" : `${FIELD} !min-h-10`}
          />
          <button type="button" aria-label={`Remove option ${position + 1}`} onClick={() => onChange(options.filter((_, at) => at !== position))} className={light ? "press flex h-10 w-10 shrink-0 items-center justify-center text-[#1C1714]/40 hover:text-[#82000D]" : ICON_BUTTON}><PiX size={13} /></button>
        </li>
      ))}
      <li><button type="button" onClick={add} className={`min-h-10 text-xs ${light ? "font-semibold text-[#82000D]" : "text-[#cea8aa]"}`}>+ Add option</button></li>
    </ul>
  );
}

/** Grows a textarea with its text, so long questions read in full while editing. */
function useAutoGrow(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  return ref;
}

function AddBar({ onAdd }: { onAdd: (type: QuestionType) => void }) {
  const [type, setType] = useState<QuestionType>("short");
  return (
    <div className="flex flex-wrap items-center gap-2 border border-dashed border-white/20 p-3">
      <div className="w-full sm:w-52"><Select value={type} onChange={(next) => setType(next as QuestionType)} options={QUESTION_TYPES.filter((item) => item.value !== "section")} label="New question type" /></div>
      <button type="button" onClick={() => onAdd(type)} className="press inline-flex min-h-11 items-center gap-2 border border-[#82000d] bg-[#82000d] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#faf8f4] hover:bg-[#9a1420]"><PiPlus size={14} aria-hidden="true" /> Add question</button>
      <button type="button" onClick={() => onAdd("section")} className="press inline-flex min-h-11 items-center gap-2 border border-white/15 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/65 hover:border-white/35"><PiPlus size={14} aria-hidden="true" /> Section</button>
    </div>
  );
}

interface EditorProps {
  questions: Question[];
  onChange: (questions: Question[]) => void;
  activeId: string | null;
  onActive: (id: string | null) => void;
}

/* --------------------------------------------- Cards, like Google Forms */

/** Every question as a card. The selected card opens for editing; the others show what respondents will see. */
export function CardsEditor({ questions, onChange, activeId, onActive }: EditorProps) {
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const focusNew = useRef<string | null>(null);

  useEffect(() => {
    if (!focusNew.current) return;
    const element = document.getElementById(`edit-label-${focusNew.current}`) as HTMLInputElement | null;
    focusNew.current = null;
    element?.focus();
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  const add = (type: QuestionType) => {
    const question = edit.create(type);
    focusNew.current = question.id;
    onChange([...questions, question]);
    onActive(question.id);
  };

  const numbers = new Map<string, number>();
  for (const item of questions) if (item.type !== "section") numbers.set(item.id, numbers.size + 1);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {questions.length === 0 && <p className={`px-6 py-10 text-center text-sm text-white/50 ${PANEL}`}>No questions yet. Add the first one below.</p>}
      {questions.map((question, index) => {
        const isSection = question.type === "section";
        const active = question.id === activeId;
        const Icon = TYPE_ICONS[question.type];
        return (
          <section
            key={question.id}
            onFocusCapture={() => { if (!active) onActive(question.id); }}
            onDragOver={(event) => { if (dragFrom === null) return; event.preventDefault(); if (dragOver !== index) setDragOver(index); }}
            onDrop={(event) => { event.preventDefault(); if (dragFrom !== null) onChange(edit.move(questions, dragFrom, index)); setDragFrom(null); setDragOver(null); }}
            className={`relative border bg-[#251e1a] transition-[border-color,opacity] duration-150 ${dragFrom === index ? "opacity-50" : ""} ${dragOver === index && dragFrom !== null && dragFrom !== index ? "border-[#cea8aa]" : active ? "border-white/20" : isSection ? "border-[#a8323c]/40" : "border-white/10"}`}
          >
            {active && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-[#82000d]" />}
            <div className="flex items-start gap-1 p-3 sm:p-4">
              <span
                draggable
                role="button"
                tabIndex={0}
                aria-label={`Move question ${index + 1}. Drag, or use the arrow keys.`}
                onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(index)); setDragFrom(index); }}
                onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
                onKeyDown={(event) => { if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); onChange(edit.move(questions, index, index + (event.key === "ArrowUp" ? -1 : 1))); } }}
                className="mt-2 hidden h-8 w-6 shrink-0 cursor-grab touch-none select-none items-center justify-center text-white/30 hover:text-white/70 active:cursor-grabbing sm:flex"
              >
                <PiDotsSixVertical size={16} aria-hidden="true" />
              </span>

              {active ? (
                <div className="min-w-0 flex-1">
                  <input id={`edit-label-${question.id}`} value={question.label} maxLength={300} onChange={(event) => onChange(edit.update(questions, index, { label: event.target.value }))} aria-label={isSection ? `Section ${index + 1} heading` : `Question ${index + 1}`} placeholder={isSection ? "Section heading" : "Question"} className={`${FIELD} bg-white/[0.03] ${isSection ? "font-serif sm:!text-lg" : "font-medium"}`} />
                  <div className="mt-2">
                    <TypeRoleRequired question={question} onType={(type) => onChange(edit.type(questions, index, type))} onRole={(role) => onChange(edit.role(questions, index, role))} onRequired={(required) => onChange(edit.update(questions, index, { required }))} />
                  </div>
                  {!isSection && <input value={question.help ?? ""} maxLength={300} onChange={(event) => onChange(edit.update(questions, index, { help: event.target.value || undefined }))} aria-label={`Help text for question ${index + 1}`} placeholder="Help text (optional)" className={`${FIELD} mt-2 !min-h-10 text-white/75`} />}
                  {hasOptions(question.type) && <div className="mt-3"><Options question={question} onChange={(options) => onChange(edit.update(questions, index, { options }))} /></div>}
                  {question.type === "money" && <div className="mt-3"><Currencies question={question} onChange={(options) => onChange(edit.update(questions, index, { options }))} /></div>}
                  <div className="mt-3 flex items-center justify-end gap-0.5 border-t border-white/[0.07] pt-2">
                    <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => onChange(edit.move(questions, index, index - 1))} className={ICON_BUTTON}><PiArrowUp size={15} /></button>
                    <button type="button" aria-label="Move down" disabled={index === questions.length - 1} onClick={() => onChange(edit.move(questions, index, index + 1))} className={ICON_BUTTON}><PiArrowDown size={15} /></button>
                    <button type="button" aria-label="Duplicate" onClick={() => { const next = edit.duplicate(questions, index); onChange(next); onActive(next[index + 1].id); }} className={ICON_BUTTON}><PiCopy size={15} /></button>
                    <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/10" />
                    <button type="button" aria-label="Delete question" onClick={() => { onChange(edit.remove(questions, index)); onActive(questions[index + 1]?.id ?? questions[index - 1]?.id ?? null); }} className={`${ICON_BUTTON} text-[#f0a08a]/80 hover:text-[#f0a08a]`}><PiTrash size={15} /></button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => onActive(question.id)} className="min-w-0 flex-1 py-1 text-left">
                  {isSection ? (
                    <span className="block break-words font-serif text-lg">{question.label || <span className="text-white/35">Untitled section</span>}</span>
                  ) : (
                    <>
                      <span className="flex items-start gap-2">
                        <span className="mt-0.5 w-5 shrink-0 text-xs tabular-nums text-white/35">{numbers.get(question.id)}</span>
                        <span className="min-w-0 break-words text-sm">{question.label || <span className="text-white/35">Untitled question</span>}{question.required && <span className="text-[#f0a08a]"> *</span>}</span>
                      </span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 pl-7 text-xs text-white/45">
                        <span className="inline-flex items-center gap-1.5"><Icon size={13} aria-hidden="true" /> {typeLabel(question.type)}</span>
                        {question.role && <span>· Their {question.role}</span>}
                        {hasOptions(question.type) && <span className="min-w-0 truncate">· {(question.options ?? []).slice(0, 4).join(", ")}{(question.options?.length ?? 0) > 4 ? "…" : ""}</span>}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </section>
        );
      })}
      <AddBar onAdd={add} />
    </div>
  );
}

/* --------------------------------------------- Steps, like Typeform */

const WELCOME = "__welcome";

/**
 * Typeform's builder: the questions down the side, the selected one large in the middle, as
 * respondents see it and edited in place, and its settings beside it.
 */
export function StepsEditor({ questions, onChange, activeId, onActive, title, description, onTitle, onDescription }: EditorProps & { title: string; description: string; onTitle: (title: string) => void; onDescription: (description: string) => void }) {
  const selected = activeId === WELCOME ? -1 : Math.max(-1, questions.findIndex((question) => question.id === activeId));
  const index = activeId === WELCOME || selected === -1 ? -1 : selected;
  const question = index >= 0 ? questions[index] : null;
  const numbers = new Map<string, number>();
  for (const item of questions) if (item.type !== "section") numbers.set(item.id, numbers.size + 1);
  const titleRef = useAutoGrow(title);
  const labelRef = useAutoGrow(question?.label ?? "");
  const descriptionRef = useAutoGrow(description);
  const go = (to: number) => onActive(to < 0 ? WELCOME : questions[Math.min(to, questions.length - 1)]?.id ?? WELCOME);
  const add = (type: QuestionType) => {
    const created = edit.create(type);
    const at = index + 1;
    onChange([...questions.slice(0, at), created, ...questions.slice(at)]);
    onActive(created.id);
    requestAnimationFrame(() => document.getElementById("step-label")?.focus());
  };

  const rail = (
    <nav aria-label="Questions" className="min-w-0">
      <ol className="flex gap-1.5 overflow-x-auto overscroll-x-contain pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        <li className="shrink-0">
          <button type="button" aria-current={index === -1 ? "step" : undefined} onClick={() => onActive(WELCOME)} className={`flex min-h-11 w-full items-center gap-2.5 border px-3 text-left text-xs transition-colors ${index === -1 ? "border-[#a8323c] bg-[#82000d]/25 text-white" : "border-white/10 bg-[#251e1a] text-white/65 hover:border-white/25"}`}>
            <PiHandWaving size={15} aria-hidden="true" className="shrink-0" /> <span className="whitespace-nowrap lg:truncate">Welcome</span>
          </button>
        </li>
        {questions.map((item, at) => {
          const Icon = TYPE_ICONS[item.type];
          const on = at === index;
          return (
            <li key={item.id} className="shrink-0">
              <button type="button" aria-current={on ? "step" : undefined} onClick={() => onActive(item.id)} className={`flex min-h-11 w-full max-w-[14rem] items-center gap-2.5 border px-3 text-left text-xs transition-colors lg:max-w-none ${on ? "border-[#a8323c] bg-[#82000d]/25 text-white" : "border-white/10 bg-[#251e1a] text-white/65 hover:border-white/25"}`}>
                <span className="w-4 shrink-0 text-right tabular-nums text-white/40">{item.type === "section" ? "" : numbers.get(item.id)}</span>
                <Icon size={14} aria-hidden="true" className="shrink-0 text-[#cea8aa]" />
                <span className="min-w-0 truncate">{item.label || (item.type === "section" ? "Untitled section" : "Untitled question")}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)_17rem]">
      <div className="grid content-start gap-3 lg:sticky lg:top-4">
        {rail}
        <div className="hidden lg:block"><AddBar onAdd={add} /></div>
      </div>

      <div className="min-w-0">
        <div className="site-preview relative flex min-h-[26rem] flex-col border border-white/10 bg-[#FAF8F4] text-[#1C1714] [color-scheme:light]">
          <div className="flex-1 px-5 py-8 sm:px-10 sm:py-12">
            {index === -1 ? (
              <>
                <p className="eyebrow">Welcome screen</p>
                <textarea ref={titleRef} rows={1} value={title} maxLength={150} onChange={(event) => onTitle(event.target.value)} aria-label="Form title" placeholder="Form title" className="mt-4 block w-full resize-none overflow-hidden bg-transparent font-serif text-[2.4rem] font-light leading-[1.05] outline-none placeholder:text-[#1C1714]/25 sm:text-5xl" />
                <textarea ref={descriptionRef} rows={2} value={description} maxLength={2000} onChange={(event) => onDescription(event.target.value)} aria-label="Introduction" placeholder="A sentence on what this form is for (optional)" className="mt-4 block w-full resize-none overflow-hidden bg-transparent text-base leading-relaxed text-[#1C1714]/70 outline-none placeholder:text-[#1C1714]/30" />
                <span className="btn-crimson mt-8 inline-flex h-12 items-center px-6 text-[10px] font-bold uppercase tracking-[0.3em]" style={{ boxShadow: "none" }}>Start</span>
              </>
            ) : question ? (
              <>
                <div className="flex items-start gap-3">
                  {question.type !== "section" && <span className="mt-3 shrink-0 text-[13px] font-bold tabular-nums text-[#82000D]">{numbers.get(question.id)} →</span>}
                  <textarea
                    id="step-label"
                    ref={labelRef}
                    rows={1}
                    value={question.label}
                    maxLength={300}
                    onChange={(event) => onChange(edit.update(questions, index, { label: event.target.value }))}
                    aria-label={question.type === "section" ? "Section heading" : "Question"}
                    placeholder={question.type === "section" ? "Section heading" : "Type your question"}
                    className={`block w-full min-w-0 resize-none overflow-hidden bg-transparent font-serif leading-tight outline-none placeholder:text-[#1C1714]/25 ${question.type === "section" ? "text-[2.25rem] font-light sm:text-5xl" : "text-[1.85rem] sm:text-[2.35rem]"}`}
                  />
                  {question.required && <span className="mt-2 text-2xl text-[#82000D]" aria-label="Required">*</span>}
                </div>
                {question.type !== "section" && (
                  <div className="sm:pl-[1.9rem]">
                    <input value={question.help ?? ""} maxLength={300} onChange={(event) => onChange(edit.update(questions, index, { help: event.target.value || undefined }))} aria-label="Help text" placeholder="Help text (optional)" className="mt-3 block w-full bg-transparent text-[15px] text-[#1C1714]/65 outline-none placeholder:text-[#1C1714]/30" />
                    <div className="mt-6 max-w-xl">
                      {hasOptions(question.type) ? (
                        <Options look="light" question={question} onChange={(options) => onChange(edit.update(questions, index, { options }))} />
                      ) : question.type === "rating" ? (
                        <div className="flex gap-1" aria-hidden="true">{[1, 2, 3, 4, 5].map((star) => <PiStar key={star} size={36} className="text-[#1C1714]/25" />)}</div>
                      ) : question.type === "scale" ? (
                        <div aria-hidden="true" className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">{Array.from({ length: 11 }, (_, score) => <span key={score} className="flex h-12 items-center justify-center border border-[#82000D]/15 bg-white text-[14px] tabular-nums text-[#1C1714]/60">{score}</span>)}</div>
                      ) : question.type === "money" ? (
                        <div aria-hidden="true" className="flex items-end gap-3"><span className="flex min-h-12 items-center border border-[#82000D]/20 bg-white px-3 text-base">{(question.options?.length ? question.options : DEFAULT_CURRENCIES)[0]}</span><span className="flex-1 border-b-2 border-[#82000D]/20 pb-3 font-serif text-[1.75rem] text-[#1C1714]/25">45,000,000</span></div>
                      ) : (
                        <div aria-hidden="true" className="border-b-2 border-[#82000D]/20 pb-3 font-serif text-[1.75rem] text-[#1C1714]/25">{question.type === "date" ? "dd / mm / yyyy" : "Type your answer here…"}</div>
                      )}
                    </div>
                    <span className="btn-crimson mt-8 inline-flex h-12 items-center px-6 text-[10px] font-bold uppercase tracking-[0.3em]" style={{ boxShadow: "none" }}>{index === questions.length - 1 ? "Submit" : "OK"}</span>
                  </div>
                )}
              </>
            ) : null}
          </div>
          <div className="flex items-center justify-between border-t border-[#82000D]/10 px-3 py-2">
            <span className="px-2 text-[12px] text-[#1C1714]/50">{index === -1 ? "Welcome" : question?.type === "section" ? "Section" : `Question ${numbers.get(question?.id ?? "")} of ${numbers.size}`}</span>
            <div className="flex gap-1">
              <button type="button" aria-label="Previous" disabled={index === -1} onClick={() => go(index - 1)} className="press flex h-10 w-10 items-center justify-center border border-[#82000D]/20 bg-white text-[#82000D] disabled:opacity-30"><PiCaretLeft size={16} /></button>
              <button type="button" aria-label="Next" disabled={index >= questions.length - 1} onClick={() => go(index + 1)} className="press flex h-10 w-10 items-center justify-center bg-[#82000D] text-white disabled:opacity-30"><PiCaretRight size={16} /></button>
            </div>
          </div>
        </div>
        <div className="mt-3 lg:hidden"><AddBar onAdd={add} /></div>
      </div>

      <aside aria-label="Question settings" className={`grid content-start gap-4 p-4 lg:col-start-2 xl:col-start-auto xl:sticky xl:top-4 ${PANEL}`}>
        {question ? (
          <>
            <TypeRoleRequired stacked question={question} onType={(type) => onChange(edit.type(questions, index, type))} onRole={(role) => onChange(edit.role(questions, index, role))} onRequired={(required) => onChange(edit.update(questions, index, { required }))} />
            {question.type === "money" && <Currencies question={question} onChange={(options) => onChange(edit.update(questions, index, { options }))} />}
            <div className="flex flex-wrap items-center gap-0.5 border-t border-white/[0.07] pt-3">
              <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => onChange(edit.move(questions, index, index - 1))} className={ICON_BUTTON}><PiArrowUp size={15} /></button>
              <button type="button" aria-label="Move down" disabled={index === questions.length - 1} onClick={() => onChange(edit.move(questions, index, index + 1))} className={ICON_BUTTON}><PiArrowDown size={15} /></button>
              <button type="button" aria-label="Duplicate" onClick={() => { const next = edit.duplicate(questions, index); onChange(next); onActive(next[index + 1].id); }} className={ICON_BUTTON}><PiCopy size={15} /></button>
              <span className="flex-1" />
              <button type="button" onClick={() => { onChange(edit.remove(questions, index)); onActive(questions[index + 1]?.id ?? questions[index - 1]?.id ?? WELCOME); }} className="press inline-flex min-h-10 items-center gap-1.5 px-2 text-xs text-[#f0a08a]/85 hover:text-[#f0a08a]"><PiTrash size={14} aria-hidden="true" /> Delete</button>
            </div>
          </>
        ) : (
          <p className="text-sm leading-relaxed text-white/55">The welcome screen opens the form when respondents see one question at a time. Edit the title and introduction in place.</p>
        )}
      </aside>
    </div>
  );
}

/* ---------------------------------------------------------- Live preview */

/**
 * The real public form in a frame, so phone and desktop layouts are exact. The builder's unsaved
 * state is posted in; nothing inside can submit.
 */
export function PreviewFrame({ formId, form, layout, focusId, device, fill = false }: { formId: string; form: ViewForm; layout: FormLayout; focusId: string | null; device: Device | "full"; fill?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(400);
  const latest = useRef({ form, layout, focusId });

  useEffect(() => {
    latest.current = { form, layout, focusId };
    const timer = setTimeout(() => frame.current?.contentWindow?.postMessage({ source: PREVIEW_FROM_BUILDER, ...latest.current }, window.location.origin), 120);
    return () => clearTimeout(timer);
  }, [form, layout, focusId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow || event.data?.source !== PREVIEW_READY) return;
      frame.current?.contentWindow?.postMessage({ source: PREVIEW_FROM_BUILDER, ...latest.current }, window.location.origin);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const element = wrap.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  const src = `/admin/forms/${formId}/preview?embed=1`;
  if (device === "full") return <iframe ref={frame} src={src} title="Form preview" className="h-full w-full border-0 bg-[#FAF8F4]" />;

  const [frameWidth, frameHeight] = device === "desktop" ? [1280, 800] : [390, 780];
  const bezel = device === "mobile" ? 20 : 0;
  const scale = Math.min(1, Math.max(0.2, (width - bezel) / frameWidth));
  return (
    <div ref={wrap} className={fill ? "flex h-full w-full items-start justify-center overflow-auto py-4" : "w-full"}>
      <div
        className={device === "mobile" ? "mx-auto overflow-hidden rounded-[2.2rem] border-[10px] border-[#0e0b09] bg-[#0e0b09] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.7)]" : "mx-auto overflow-hidden border border-white/15 bg-[#FAF8F4] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.7)]"}
        style={{ width: frameWidth * scale + bezel, height: frameHeight * scale + bezel }}
      >
        <div style={{ width: frameWidth, height: frameHeight, transform: `scale(${scale})`, transformOrigin: "top left" }}>
          <iframe ref={frame} src={src} title="Form preview" className="h-full w-full border-0 bg-[#FAF8F4]" />
        </div>
      </div>
    </div>
  );
}

/** Full-screen preview: the whole screen, or a desktop or phone frame. Escape closes it. */
export function PreviewOverlay({ formId, form, layout, onClose }: { formId: string; form: ViewForm; layout: FormLayout; onClose: () => void }) {
  const [frame, setFrame] = useState<Device | "full">("full");
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.documentElement.style.overflow = overflow; before?.focus?.(); };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label="Form preview" className="fixed inset-0 z-[90] flex flex-col bg-[#0e0b09]">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 bg-[#1c1714] px-3 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] sm:px-4">
        <button ref={close} type="button" onClick={onClose} className="press inline-flex min-h-10 items-center gap-2 px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#cea8aa]"><PiX size={14} aria-hidden="true" /> Back to editing</button>
        <span className="hidden text-xs text-white/55 sm:inline">Preview: nothing is sent or saved, and no one is notified.</span>
        <span className="flex-1" />
        <div role="group" aria-label="Preview size" className="inline-flex border border-white/15 p-0.5">
          {([["full", "This screen", PiArrowsOutSimple], ["desktop", "Desktop", PiMonitor], ["mobile", "Phone", PiDeviceMobile]] as const).map(([value, label, Icon]) => (
            <button key={value} type="button" aria-pressed={frame === value} onClick={() => setFrame(value)} className={`press inline-flex min-h-10 items-center gap-1.5 px-2.5 text-xs transition-colors ${frame === value ? "bg-[#82000d] text-white" : "text-white/60 hover:text-white"}`}>
              <Icon size={14} aria-hidden="true" /><span className={value === "full" ? "hidden sm:inline" : ""}>{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <PreviewFrame key={frame} formId={formId} form={form} layout={layout} focusId={null} device={frame} fill />
      </div>
    </div>
  );
}
