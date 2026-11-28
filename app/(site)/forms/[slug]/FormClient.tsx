"use client";

import { useRef, useState } from "react";
import { ArrowRight, Check, Star } from "lucide-react";
import { DEFAULT_CURRENCIES, type MoneyInput, type Question } from "@/lib/forms";
import { cn } from "@/lib/utils";

const FIELD =
  "mt-3 block w-full min-w-0 border border-[#82000D]/15 bg-white px-4 py-3 text-base text-[#1C1714] outline-none transition-colors placeholder:text-[#1C1714]/30 focus:border-[#82000D] aria-[invalid=true]:border-[#82000D] aria-[invalid=true]:bg-[#82000D]/[0.03]";
const TILE =
  "flex min-h-12 cursor-pointer select-none items-center gap-3 border px-4 py-2.5 text-[14px] leading-snug transition-[border-color,background-color] duration-150 [touch-action:manipulation]";
const tileState = (on: boolean) => (on ? "border-[#82000D] bg-[#82000D]/[0.04] text-[#1C1714]" : "border-[#82000D]/15 bg-white text-[#1C1714]/75 hover:border-[#82000D]/40");

/** Groups thousands as the visitor types, so 45000000 reads as 45,000,000. */
function grouped(text: string) {
  const clean = text.replace(/[^\d.]/g, "");
  const [whole, ...rest] = clean.split(".");
  const withCommas = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return rest.length ? `${withCommas}.${rest.join("").slice(0, 2)}` : withCommas;
}

export function QuestionInput({ question, value, onChange, invalid }: { question: Question; value: unknown; onChange: (value: unknown) => void; invalid?: boolean }) {
  const id = `q-${question.id}`;
  const described = [question.help ? `${id}-help` : null, invalid ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  const common = { "aria-invalid": invalid || undefined, "aria-describedby": described, "aria-required": question.required || undefined };

  switch (question.type) {
    case "paragraph":
      return <textarea id={id} rows={4} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} className={cn(FIELD, "resize-y")} {...common} />;

    case "choice":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} {...common} className="mt-3 grid gap-2">
          {question.options?.map((option, index) => (
            <label key={option} className={cn(TILE, tileState(value === option))}>
              <input id={index === 0 ? id : undefined} type="radio" name={id} checked={value === option} onChange={() => onChange(option)} className="h-4 w-4 shrink-0 accent-[#82000D]" />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </div>
      );

    case "checkbox": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div role="group" aria-labelledby={`${id}-label`} {...common} className="mt-3 grid gap-2 sm:grid-cols-2">
          {question.options?.map((option, index) => {
            const on = list.includes(option);
            return (
              <label key={option} className={cn(TILE, tileState(on))}>
                <input id={index === 0 ? id : undefined} type="checkbox" checked={on} onChange={() => onChange(on ? list.filter((item) => item !== option) : [...list, option])} className="h-4 w-4 shrink-0 accent-[#82000D]" />
                <span className="min-w-0 break-words">{option}</span>
              </label>
            );
          })}
        </div>
      );
    }

    case "dropdown":
      return (
        <select id={id} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} className={cn(FIELD, "appearance-auto")} {...common}>
          <option value="">Choose one</option>
          {question.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      );

    case "rating":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} {...common} className="mt-2 flex gap-1">
          {[1, 2, 3, 4, 5].map((score) => {
            const lit = Number(value) >= score;
            return (
              <button
                key={score}
                id={score === 1 ? id : undefined}
                type="button"
                role="radio"
                aria-checked={value === score}
                aria-label={`${score} out of 5`}
                onClick={() => onChange(score)}
                className="flex h-12 w-12 select-none items-center justify-center transition-transform duration-100 [touch-action:manipulation] active:scale-90"
              >
                <Star size={28} strokeWidth={1.5} className={cn("transition-colors duration-150", lit ? "fill-[#C49027] text-[#C49027]" : "text-[#1C1714]/25")} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      );

    case "scale":
      return (
        <div>
          <div role="radiogroup" aria-labelledby={`${id}-label`} {...common} className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-11">
            {Array.from({ length: 11 }, (_, score) => (
              <button
                key={score}
                id={score === 0 ? id : undefined}
                type="button"
                role="radio"
                aria-checked={value === score}
                onClick={() => onChange(score)}
                className={cn(
                  "flex h-12 select-none items-center justify-center border text-[14px] tabular-nums transition-[background-color,border-color,color,transform] duration-150 [touch-action:manipulation] active:scale-95",
                  value === score ? "border-[#82000D] bg-[#82000D] text-white" : "border-[#82000D]/15 bg-white text-[#1C1714]/70 hover:border-[#82000D]/40"
                )}
              >
                {score}
              </button>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-[#1C1714]/45" aria-hidden="true"><span>0 · Not likely</span><span>10 · Very likely</span></div>
        </div>
      );

    case "money": {
      const money = (value && typeof value === "object" ? value : {}) as MoneyInput;
      const currencies = question.options?.length ? question.options : DEFAULT_CURRENCIES;
      const currency = currencies.includes(String(money.currency)) ? String(money.currency) : currencies[0];
      return (
        <div className="mt-3 flex min-w-0">
          <select aria-label="Currency" value={currency} onChange={(event) => onChange({ ...money, currency: event.target.value })} className="min-h-12 shrink-0 border border-r-0 border-[#82000D]/15 bg-[#F3EFE9] px-3 text-base text-[#1C1714] outline-none focus:border-[#82000D]">
            {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
          <input
            id={id}
            type="text"
            inputMode="decimal"
            enterKeyHint="next"
            autoComplete="off"
            placeholder="45,000,000"
            value={String(money.amount ?? "")}
            onChange={(event) => onChange({ currency, amount: grouped(event.target.value) })}
            className={cn(FIELD, "mt-0 tabular-nums")}
            {...common}
          />
        </div>
      );
    }

    default: {
      const type = question.type === "email" ? "email" : question.type === "phone" ? "tel" : question.type === "date" ? "date" : "text";
      return (
        <input
          id={id}
          type={type}
          inputMode={question.type === "number" ? "decimal" : question.type === "phone" ? "tel" : question.type === "email" ? "email" : undefined}
          autoComplete={question.role === "name" ? "name" : question.role === "email" ? "email" : question.role === "phone" ? "tel" : "off"}
          autoCapitalize={question.type === "email" ? "none" : undefined}
          spellCheck={question.type === "email" || question.type === "phone" ? false : undefined}
          enterKeyHint="next"
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
          className={cn(FIELD, question.type === "date" && "min-h-12")}
          {...common}
        />
      );
    }
  }
}

export default function FormClient({ slug, questions, confirmation, source }: { slug: string; questions: Question[]; confirmation: string; source: string | null }) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [done, setDone] = useState(false);
  const trap = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/forms/${encodeURIComponent(slug)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers, website: trap.current?.value ?? "", source }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError({ text: data.error || "Your answers could not be sent. Please try again.", field: data.field });
        if (data.field) {
          const block = document.getElementById(`block-${data.field}`);
          block?.scrollIntoView({ behavior: "smooth", block: "center" });
          (document.getElementById(`q-${data.field}`) as HTMLElement | null)?.focus({ preventScroll: true });
        }
        return;
      }
      setDone(true);
      requestAnimationFrame(() => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      setError({ text: "Your connection dropped. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div ref={top} role="status" className="mt-10 scroll-mt-32 border border-[#82000D]/10 bg-white px-6 py-14 text-center">
        <span className="mx-auto mb-7 flex h-14 w-14 items-center justify-center bg-[#82000D]"><Check size={26} className="text-white" aria-hidden="true" /></span>
        <p className="font-serif text-3xl text-[#1C1714]">Thank you</p>
        <p className="mx-auto mt-3 max-w-sm text-[14px] leading-relaxed text-[#1C1714]/70">{confirmation}</p>
      </div>
    );
  }

  // Question numbers skip section headings.
  const numbers = new Map<string, number>();
  for (const question of questions) if (question.type !== "section") numbers.set(question.id, numbers.size + 1);
  return (
    <form onSubmit={submit} noValidate className="mt-10 grid gap-9" aria-busy={busy}>
      {questions.map((question) => {
        if (question.type === "section") {
          return (
            <h2 key={question.id} className="border-t border-[#82000D]/10 pt-9 font-serif text-[1.75rem] leading-tight text-[#1C1714]">
              {question.label}
            </h2>
          );
        }
        const invalid = error?.field === question.id;
        return (
          <div key={question.id} id={`block-${question.id}`} className="min-w-0 scroll-mt-32">
            <label id={`q-${question.id}-label`} htmlFor={`q-${question.id}`} className="flex gap-3 text-[15px] font-semibold leading-snug text-[#1C1714]">
              <span className="w-5 shrink-0 pt-px text-[11px] font-bold tabular-nums text-[#82000D]/60" aria-hidden="true">{String(numbers.get(question.id)).padStart(2, "0")}</span>
              <span className="min-w-0 break-words">
                {question.label}
                {question.required ? <span className="text-[#82000D]" aria-hidden="true"> *</span> : <span className="ml-1.5 text-[12px] font-normal text-[#1C1714]/40">Optional</span>}
              </span>
            </label>
            <div className="pl-8">
              {question.help && <p id={`q-${question.id}-help`} className="mt-1 text-[13px] leading-relaxed text-[#1C1714]/55">{question.help}</p>}
              <QuestionInput
                question={question}
                value={answers[question.id]}
                invalid={invalid}
                onChange={(value) => {
                  setAnswers((current) => ({ ...current, [question.id]: value }));
                  if (invalid) setError(null);
                }}
              />
              {invalid && <p id={`q-${question.id}-error`} role="alert" className="mt-2 text-[13px] font-medium text-[#82000D]">{error?.text}</p>}
            </div>
          </div>
        );
      })}

      {/* People never see this field; bots that fill every input do. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>

      <div className="grid gap-4 border-t border-[#82000D]/10 pt-8">
        {error && !error.field && <p role="alert" className="text-[13px] font-medium text-[#82000D]">{error?.text}</p>}
        <button
          type="submit"
          disabled={busy}
          style={{ boxShadow: "none" }}
          className="btn-crimson flex h-14 w-full select-none items-center justify-center gap-3 text-[10px] font-bold uppercase tracking-[0.4em] [touch-action:manipulation] disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? "Sending…" : <>Send answers <ArrowRight size={14} aria-hidden="true" /></>}
        </button>
        <p className="text-center text-[12px] leading-relaxed text-[#1C1714]/45">Your answers go only to Pavani Realty Co and are used to help you.</p>
      </div>
    </form>
  );
}
