"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronUp, CornerDownLeft } from "lucide-react";
import { hasOptions, layoutOf, validateAnswers, type FormLayout, type FormSettings, type Question } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { QuestionInput } from "./QuestionInput";
import { trackLead } from "@/lib/analytics";

export interface ViewForm {
  slug: string;
  title: string;
  description: string;
  property_title: string | null;
  questions: Question[];
  settings: FormSettings;
}

interface Props {
  form: ViewForm;
  /** Where the visitor came from (?src=qr, whatsapp…), saved with the response. */
  source?: string | null;
  /** Preview: validates like the real thing but never sends, saves or notifies. */
  preview?: boolean;
  /** The form no longer takes responses. */
  closed?: boolean;
  /** The builder's selected question: the preview scrolls or steps to it. */
  focusId?: string | null;
  /** Shows a layout other than the saved one (the builder's live preview). */
  layout?: FormLayout;
}

type Answers = Record<string, unknown>;
type Problem = { text: string; field?: string } | null;
type Screen = { kind: "welcome" } | { kind: "section"; q: Question } | { kind: "q"; q: Question; number: number };

const AUTO_ADVANCE = new Set(["choice", "rating", "scale", "dropdown"]);
const TEXT_LIKE = new Set(["short", "paragraph", "email", "phone", "number", "money", "date"]);

// Scoped motion for the one-question screens, and the site's floating buttons kept off forms.
const STYLES = `
@keyframes pv-in-up{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@keyframes pv-in-down{from{opacity:0;transform:translateY(-18px)}to{opacity:1;transform:none}}
@keyframes pv-fade{from{opacity:0}to{opacity:1}}
.pv-step{animation:pv-in-up 300ms var(--ease-out) both}
.pv-step[data-dir="back"]{animation-name:pv-in-down}
.pv-flash{animation:pv-flash 1400ms var(--ease-out)}
@keyframes pv-flash{0%,30%{box-shadow:0 0 0 3px rgba(130,0,13,.28)}100%{box-shadow:0 0 0 3px rgba(130,0,13,0)}}
@media (prefers-reduced-motion: reduce){.pv-step,.pv-step[data-dir="back"]{animation:pv-fade 160ms linear both}.pv-flash{animation:none}}
.wa-fab,.social-rail{display:none!important}
`;

/** The whole public form page: header, then the form in its layout. Shared by /forms/[slug] and the admin preview. */
export default function FormScreen({ form, source = null, preview = false, closed = false, focusId = null, layout }: Props) {
  const mode = layout ?? layoutOf(form.settings);
  return (
    <div className="flex min-h-svh flex-col bg-[#FAF8F4] text-[#1C1714]">
      <style>{STYLES}</style>
      <header className="shrink-0 border-b border-[#82000D]/10 bg-[#FAF8F4]/95 pt-[env(safe-area-inset-top)]">
        <div className={cn("mx-auto flex h-16 w-full items-center px-4 sm:h-20 sm:px-6", mode === "single" ? "max-w-5xl" : "max-w-2xl")}>
          <Link href="/" aria-label="Pavani Realty Co home" className="press inline-flex min-h-11 items-center" onClick={(event) => { if (preview) event.preventDefault(); }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the site's SVG wordmark */}
            <img src="/logo-crimson.svg" alt="Pavani Realty Co" className="h-9 w-auto sm:h-11" />
          </Link>
        </div>
      </header>
      {closed ? (
        <main className="mx-auto w-full max-w-2xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
          <Intro form={form} />
          <div className="mt-10 border border-[#82000D]/10 bg-white px-6 py-12 text-center">
            <p className="font-serif text-2xl">This form has closed</p>
            <p className="mx-auto mt-3 max-w-sm text-[14px] leading-relaxed text-[#1C1714]/65">It is no longer taking responses. Thank you for your interest.</p>
            <Link href="/contact" className="btn-crimson mx-auto mt-8 inline-flex h-12 items-center px-7 text-[10px] font-bold uppercase tracking-[0.3em]" style={{ boxShadow: "none" }}>Contact Pavani</Link>
          </div>
        </main>
      ) : (
        <FormBody key={mode} form={form} source={source} preview={preview} focusId={focusId} mode={mode} />
      )}
    </div>
  );
}

function Intro({ form, large }: { form: ViewForm; large?: boolean }) {
  return (
    <>
      <p className="eyebrow break-words">{form.property_title || "Pavani Realty Co"}</p>
      <h1 className={cn("mt-4 break-words font-serif font-light leading-[1.05]", large ? "text-[2.75rem] sm:text-6xl" : "text-[2.5rem] sm:text-5xl")}>{form.title}</h1>
      {form.description && <p className={cn("mt-5 max-w-xl whitespace-pre-line leading-relaxed text-[#1C1714]/70", large ? "text-base sm:text-lg" : "text-[15px]")}>{form.description}</p>}
    </>
  );
}

function FormBody({ form, source, preview, focusId, mode }: { form: ViewForm; source: string | null; preview: boolean; focusId: string | null; mode: FormLayout }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [problem, setProblem] = useState<Problem>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const trap = useRef<HTMLInputElement>(null);
  const confirmation = form.settings?.confirmation || "Thank you. Your answers have been sent.";

  /** Checks everything the server checks, then sends (or, in a preview, only pretends to). */
  const submit = useCallback(async (current: Answers): Promise<Problem> => {
    const local = validateAnswers(form.questions, current);
    if (!local.ok) return { text: local.error, field: local.field };
    if (preview) {
      setDone(true);
      return null;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/forms/${encodeURIComponent(form.slug)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers: current, website: trap.current?.value ?? "", source }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return { text: data.error || "Your answers could not be sent. Please try again.", field: data.field };
      trackLead({ source: "form", form: form.slug });
      setDone(true);
      return null;
    } catch {
      return { text: "Your connection dropped. Please try again." };
    } finally {
      setBusy(false);
    }
  }, [form.questions, form.slug, preview, source]);

  const restart = () => { setAnswers({}); setProblem(null); setDone(false); };
  const honeypot = (
    <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
      <label>Website<input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
    </div>
  );

  if (done) return <ThankYou confirmation={confirmation} preview={preview} onRestart={restart} wide={mode === "single"} />;
  const shared = { form, answers, setAnswers, problem, setProblem, busy, submit, preview, focusId, honeypot };
  return mode === "single" ? <StepForm {...shared} /> : <PageForm {...shared} />;
}

interface LayoutProps {
  form: ViewForm;
  answers: Answers;
  setAnswers: React.Dispatch<React.SetStateAction<Answers>>;
  problem: Problem;
  setProblem: (problem: Problem) => void;
  busy: boolean;
  submit: (answers: Answers) => Promise<Problem>;
  preview: boolean;
  focusId: string | null;
  honeypot: React.ReactNode;
}

function ThankYou({ confirmation, preview, onRestart, wide }: { confirmation: string; preview: boolean; onRestart: () => void; wide: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "start" }); ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <main className={cn("mx-auto flex w-full flex-1 flex-col justify-center px-4 py-16 sm:px-6", wide ? "max-w-3xl" : "max-w-2xl")}>
      <div ref={ref} tabIndex={-1} role="status" className="pv-step border border-[#82000D]/10 bg-white px-6 py-14 text-center outline-none">
        <span className="mx-auto mb-7 flex h-14 w-14 items-center justify-center bg-[#82000D]"><Check size={26} className="text-white" aria-hidden="true" /></span>
        <p className="font-serif text-3xl">Thank you</p>
        <p className="mx-auto mt-3 max-w-sm text-[14px] leading-relaxed text-[#1C1714]/70">{confirmation}</p>
        {preview && (
          <>
            <p className="mx-auto mt-6 max-w-sm text-[12px] text-[#1C1714]/45">Preview: nothing was sent and no one was notified.</p>
            <button type="button" onClick={onRestart} className="press mt-4 inline-flex min-h-11 items-center px-4 text-[10px] font-bold uppercase tracking-[0.3em] text-[#82000D]">Start again</button>
          </>
        )}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------- One page */

function PageForm({ form, answers, setAnswers, problem, setProblem, busy, submit, preview, focusId, honeypot }: LayoutProps) {
  const numbers = useMemo(() => {
    const map = new Map<string, number>();
    for (const question of form.questions) if (question.type !== "section") map.set(question.id, map.size + 1);
    return map;
  }, [form.questions]);
  const required = form.questions.some((question) => question.required);

  // The builder's selected question scrolls into view and flashes once.
  useEffect(() => {
    if (!focusId) return;
    const block = document.getElementById(`block-${focusId}`);
    if (!block) return;
    block.scrollIntoView({ behavior: "smooth", block: "center" });
    block.classList.remove("pv-flash");
    void block.offsetWidth;
    block.classList.add("pv-flash");
  }, [focusId]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    const result = await submit(answers);
    if (!result) return;
    setProblem(result);
    if (result.field) {
      document.getElementById(`block-${result.field}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      document.getElementById(`q-${result.field}`)?.focus({ preventScroll: true });
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-24 pt-12 sm:px-6 sm:pt-16">
      <Intro form={form} />
      {required && <p className="mt-6 text-[12px] text-[#1C1714]/50"><span className="text-[#82000D]">*</span> marks a required question.</p>}
      <form onSubmit={onSubmit} noValidate className="mt-10 grid gap-9" aria-busy={busy}>
        {form.questions.length === 0 && <p className="border border-dashed border-[#82000D]/20 px-6 py-10 text-center text-[14px] text-[#1C1714]/50">No questions yet.</p>}
        {form.questions.map((question) => {
          if (question.type === "section") {
            return <h2 key={question.id} id={`block-${question.id}`} className="border-t border-[#82000D]/10 pt-9 font-serif text-[1.75rem] leading-tight">{question.label}</h2>;
          }
          const invalid = problem?.field === question.id;
          return (
            <div key={question.id} id={`block-${question.id}`} className="min-w-0 scroll-mt-32">
              <label id={`q-${question.id}-label`} htmlFor={`q-${question.id}`} className="flex gap-3 text-[15px] font-semibold leading-snug">
                <span className="w-5 shrink-0 pt-px text-[11px] font-bold tabular-nums text-[#82000D]/60" aria-hidden="true">{String(numbers.get(question.id)).padStart(2, "0")}</span>
                <span className="min-w-0 break-words">
                  {question.label}
                  {question.required ? <span className="text-[#82000D]" aria-hidden="true"> *</span> : <span className="ms-1.5 text-[12px] font-normal text-[#1C1714]/40">Optional</span>}
                </span>
              </label>
              <div className="ps-8">
                {question.help && <p id={`q-${question.id}-help`} className="mt-1 text-[13px] leading-relaxed text-[#1C1714]/55">{question.help}</p>}
                <QuestionInput question={question} value={answers[question.id]} invalid={invalid} onChange={(value) => { setAnswers((current) => ({ ...current, [question.id]: value })); if (invalid) setProblem(null); }} />
                {invalid && <p id={`q-${question.id}-error`} role="alert" className="mt-2 text-[13px] font-medium text-[#82000D]">{problem?.text}</p>}
              </div>
            </div>
          );
        })}
        {honeypot}
        <div className="grid gap-4 border-t border-[#82000D]/10 pt-8">
          {problem && !problem.field && <p role="alert" className="text-[13px] font-medium text-[#82000D]">{problem.text}</p>}
          <button type="submit" disabled={busy} style={{ boxShadow: "none" }} className="btn-crimson flex h-14 w-full select-none items-center justify-center gap-3 text-[10px] font-bold uppercase tracking-[0.4em] [touch-action:manipulation] disabled:cursor-wait disabled:opacity-60">
            {busy ? "Sending…" : <>{preview ? "Send (preview)" : "Send answers"} <ArrowRight size={14} aria-hidden="true" /></>}
          </button>
          <p className="text-center text-[12px] leading-relaxed text-[#1C1714]/45">{preview ? "Preview: nothing is sent and no one is notified." : "Your answers go only to Pavani Realty Co and are used to help you."}</p>
        </div>
      </form>
    </main>
  );
}

/* ------------------------------------------------------ One at a time */

function StepForm({ form, answers, setAnswers, problem, setProblem, busy, submit, preview, focusId, honeypot }: LayoutProps) {
  const screens = useMemo<Screen[]>(() => {
    const asked = form.questions.filter((q) => q.type !== "section").map((q) => q.id);
    return [{ kind: "welcome" as const }, ...form.questions.map((q): Screen => (q.type === "section" ? { kind: "section", q } : { kind: "q", q, number: asked.indexOf(q.id) + 1 }))];
  }, [form.questions]);
  const total = screens.filter((screen) => screen.kind === "q").length;
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<"next" | "back">("next");
  const userMoved = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const at = Math.min(step, screens.length - 1);
  const screen = screens[at];
  const last = at === screens.length - 1;
  const answered = screens.slice(1, at + 1).filter((item) => item.kind === "q").length;

  const goto = useCallback((index: number, byUser = true) => {
    if (timer.current) clearTimeout(timer.current);
    const next = Math.max(0, Math.min(screens.length - 1, index));
    setDir(next >= at ? "next" : "back");
    userMoved.current = byUser;
    setStep(next);
    setProblem(null);
  }, [at, screens.length, setProblem]);

  // The builder's selected question: jump to its screen without taking focus from the editor.
  useEffect(() => {
    if (!focusId) return;
    const index = screens.findIndex((item) => item.kind !== "welcome" && item.q.id === focusId);
    if (index >= 0) {
      const timer = setTimeout(() => goto(index, false), 0);
      return () => clearTimeout(timer);
    }
  }, [focusId, screens, goto]);

  // After a person moves, focus the answer (or the question, for taps) so keyboards and screen readers follow.
  useEffect(() => {
    if (!userMoved.current) return;
    const frame = requestAnimationFrame(() => {
      const target = screen.kind === "q" && TEXT_LIKE.has(screen.q.type) ? document.getElementById(`q-${screen.q.id}`) : root.current?.querySelector<HTMLElement>("[data-step-heading]");
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [at, screen]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function advance(current: Answers = answers) {
    if (busy) return;
    if (screen.kind === "q") {
      const check = validateAnswers([screen.q], current);
      if (!check.ok) { setProblem({ text: check.error, field: check.field }); return; }
    }
    if (!last) { goto(at + 1); return; }
    const result = await submit(current);
    if (!result) return;
    setProblem(result);
    if (result.field) {
      const index = screens.findIndex((item) => item.kind === "q" && item.q.id === result.field);
      if (index >= 0) { setDir("back"); userMoved.current = true; setStep(index); setProblem(result); }
    }
  }

  function change(question: Question, value: unknown) {
    const next = { ...answers, [question.id]: value };
    setAnswers(next);
    if (problem?.field === question.id) setProblem(null);
    // One tap answers these, so move on as Typeform does, after a beat to see the choice land.
    if (AUTO_ADVANCE.has(question.type) && !last && value !== "") {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void advance(next), 420);
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    const target = event.target as HTMLElement;
    const tag = target.tagName;
    if (event.key === "Enter" && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
      if (tag === "BUTTON" || tag === "A" || tag === "SELECT") return;
      event.preventDefault();
      void advance();
      return;
    }
    // Letter keys pick options, as on Typeform, unless the person is typing.
    if (screen.kind === "q" && hasOptions(screen.q.type) && screen.q.type !== "dropdown" && /^[a-z]$/i.test(event.key) && !event.metaKey && !event.ctrlKey && tag !== "TEXTAREA" && !(tag === "INPUT" && (target as HTMLInputElement).type === "text")) {
      const option = screen.q.options?.[event.key.toUpperCase().charCodeAt(0) - 65];
      if (!option) return;
      event.preventDefault();
      if (screen.q.type === "checkbox") {
        const list = Array.isArray(answers[screen.q.id]) ? (answers[screen.q.id] as string[]) : [];
        change(screen.q, list.includes(option) ? list.filter((item) => item !== option) : [...list, option]);
      } else change(screen.q, option);
    }
  }

  const invalid = screen.kind === "q" && problem?.field === screen.q.id;
  const action = last ? (busy ? "Sending…" : preview ? "Submit (preview)" : "Submit") : screen.kind === "welcome" ? "Start" : screen.kind === "section" ? "Continue" : "OK";

  return (
    <div ref={root} onKeyDown={onKeyDown} className="flex min-h-0 flex-1 flex-col">
      <div className="h-1 w-full shrink-0 bg-[#82000D]/10" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered}>
        <div className="h-full bg-[#82000D] transition-[width] duration-500 ease-[var(--ease-out)]" style={{ width: `${total ? (answered / total) * 100 : 0}%` }} />
      </div>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-5 py-10 sm:px-8 sm:py-14">
        <div key={at} data-dir={dir} className="pv-step min-w-0">
          {screen.kind === "welcome" ? (
            <div>
              <div data-step-heading tabIndex={-1} className="outline-none"><Intro form={form} large /></div>
              {total === 0 && <p className="mt-8 text-[14px] text-[#1C1714]/50">No questions yet.</p>}
            </div>
          ) : screen.kind === "section" ? (
            <h2 data-step-heading tabIndex={-1} className="break-words font-serif text-[2.25rem] font-light leading-tight outline-none sm:text-5xl">{screen.q.label}</h2>
          ) : (
            <div>
              <label id={`q-${screen.q.id}-label`} htmlFor={`q-${screen.q.id}`} data-step-heading tabIndex={-1} className="flex items-start gap-3 outline-none">
                <span className="mt-2.5 flex shrink-0 items-center gap-1 text-[13px] font-bold tabular-nums text-[#82000D]" aria-hidden="true">{screen.number}<ArrowRight size={12} /></span>
                <span className="min-w-0 break-words font-serif text-[1.85rem] leading-tight sm:text-[2.35rem]">
                  {screen.q.label}
                  {screen.q.required && <span className="text-[#82000D]" aria-hidden="true"> *</span>}
                  <span className="sr-only">{screen.q.required ? " (required)" : " (optional)"}</span>
                </span>
              </label>
              <div className="ps-0 sm:pl-[1.9rem]">
                {screen.q.help && <p id={`q-${screen.q.id}-help`} className="mt-3 text-[15px] leading-relaxed text-[#1C1714]/60">{screen.q.help}</p>}
                <QuestionInput look="step" question={screen.q} value={answers[screen.q.id]} invalid={invalid} onChange={(value) => change(screen.q, value)} />
                {invalid && <p id={`q-${screen.q.id}-error`} role="alert" className="mt-3 inline-flex bg-[#82000D]/[0.07] px-3 py-1.5 text-[13px] font-medium text-[#82000D]">{problem?.text}</p>}
              </div>
            </div>
          )}

          {problem && !problem.field && <p role="alert" className="mt-6 text-[13px] font-medium text-[#82000D]">{problem.text}</p>}
          <div className={cn("mt-8 flex items-center gap-4", screen.kind === "q" && "sm:pl-[1.9rem]")}>
            <button type="button" onClick={() => void advance()} disabled={busy} style={{ boxShadow: "none" }} className="btn-crimson inline-flex h-12 select-none items-center gap-2.5 px-6 text-[10px] font-bold uppercase tracking-[0.3em] [touch-action:manipulation] disabled:opacity-60">
              {action}{!last && screen.kind === "q" ? <Check size={14} aria-hidden="true" /> : <ArrowRight size={14} aria-hidden="true" />}
            </button>
            <span className="hidden items-center gap-1 text-[12px] text-[#1C1714]/45 [@media(pointer:fine)]:inline-flex">press <b className="font-semibold">Enter</b> <CornerDownLeft size={12} aria-hidden="true" /></span>
          </div>
          {last && <p className="mt-5 text-[12px] text-[#1C1714]/45">{preview ? "Preview: nothing is sent and no one is notified." : "Your answers go only to Pavani Realty Co and are used to help you."}</p>}
        </div>
        {honeypot}
      </main>

      <nav aria-label="Questions" className="sticky bottom-0 z-10 shrink-0 border-t border-[#82000D]/10 bg-[#FAF8F4]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center gap-3 px-4 sm:px-6">
          <span className="text-[12px] tabular-nums text-[#1C1714]/55">{total ? `${answered} of ${total} answered` : ""}</span>
          <span className="flex-1" />
          <button type="button" aria-label="Previous question" disabled={at === 0} onClick={() => goto(at - 1)} className="press flex h-11 w-11 items-center justify-center border border-[#82000D]/20 bg-white text-[#82000D] transition-opacity disabled:opacity-30"><ChevronUp size={18} /></button>
          <button type="button" aria-label="Next question" disabled={last || busy} onClick={() => void advance()} className="press flex h-11 w-11 items-center justify-center bg-[#82000D] text-white transition-opacity disabled:opacity-30"><ChevronDown size={18} /></button>
        </div>
      </nav>
    </div>
  );
}
