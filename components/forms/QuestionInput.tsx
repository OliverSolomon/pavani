"use client";

import { Check, Star } from "lucide-react";
import { DEFAULT_CURRENCIES, type MoneyInput, type Question } from "@/lib/forms";
import { cn } from "@/lib/utils";

/** "page" is the compact field used on the one-page form; "step" is the large one-question screen. */
export type Look = "page" | "step";

const FIELD = {
  page: "mt-3 block w-full min-w-0 border border-[#82000D]/15 bg-white px-4 py-3 text-base text-[#1C1714] outline-none transition-colors placeholder:text-[#1C1714]/30 focus:border-[#82000D] aria-[invalid=true]:border-[#82000D] aria-[invalid=true]:bg-[#82000D]/[0.03]",
  step: "mt-6 block w-full min-w-0 border-0 border-b-2 border-[#82000D]/20 bg-transparent px-0 pb-3 pt-2 font-serif text-[1.75rem] leading-tight text-[#1C1714] outline-none transition-colors placeholder:text-[#1C1714]/25 focus:border-[#82000D] aria-[invalid=true]:border-[#82000D] sm:text-[2rem]",
};
const TILE = {
  page: "flex min-h-12 cursor-pointer select-none items-center gap-3 border px-4 py-2.5 text-[14px] leading-snug transition-[border-color,background-color] duration-150 [touch-action:manipulation]",
  step: "flex min-h-14 cursor-pointer select-none items-center gap-3 border px-3.5 py-3 text-[15px] leading-snug transition-[border-color,background-color,transform] duration-150 [touch-action:manipulation] active:scale-[0.985] sm:text-base",
};
const tileState = (on: boolean) => (on ? "border-[#82000D] bg-[#82000D]/[0.05] text-[#1C1714]" : "border-[#82000D]/15 bg-white text-[#1C1714]/80 hover:border-[#82000D]/45");
const letter = (index: number) => String.fromCharCode(65 + index);

/** Groups thousands as the visitor types, so 45000000 reads as 45,000,000. */
function grouped(text: string) {
  const clean = text.replace(/[^\d.]/g, "");
  const [whole, ...rest] = clean.split(".");
  const withCommas = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return rest.length ? `${withCommas}.${rest.join("").slice(0, 2)}` : withCommas;
}

/** A small square with the option's letter, as Typeform shows; it fills in when chosen. */
function Key({ index, on, round }: { index: number; on: boolean; round?: boolean }) {
  return (
    <span aria-hidden="true" className={cn("flex h-7 w-7 shrink-0 items-center justify-center border text-[11px] font-bold transition-colors", round && "rounded-full", on ? "border-[#82000D] bg-[#82000D] text-white" : "border-[#82000D]/25 bg-white text-[#82000D]/70")}>
      {on ? <Check size={13} strokeWidth={3} /> : letter(index)}
    </span>
  );
}

export function QuestionInput({ question, value, onChange, invalid, look = "page" }: { question: Question; value: unknown; onChange: (value: unknown) => void; invalid?: boolean; look?: Look }) {
  const id = `q-${question.id}`;
  const described = [question.help ? `${id}-help` : null, invalid ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  const common = { "aria-invalid": invalid || undefined, "aria-describedby": described, "aria-required": question.required || undefined };
  const step = look === "step";

  switch (question.type) {
    case "paragraph":
      return <textarea id={id} rows={step ? 3 : 4} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} placeholder={step ? "Type your answer here…" : undefined} className={cn(FIELD[look], "resize-y", step && "text-xl sm:text-2xl")} {...common} />;

    case "choice":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} {...common} className={cn("grid gap-2", step ? "mt-6 max-w-xl" : "mt-3")}>
          {question.options?.map((option, index) => (
            <label key={option} className={cn(TILE[look], tileState(value === option))}>
              <input id={index === 0 ? id : undefined} type="radio" name={id} checked={value === option} onChange={() => onChange(option)} className={step ? "sr-only" : "h-4 w-4 shrink-0 accent-[#82000D]"} />
              {step && <Key index={index} on={value === option} round />}
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </div>
      );

    case "checkbox": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div role="group" aria-labelledby={`${id}-label`} {...common} className={cn("grid gap-2", step ? "mt-6 max-w-xl" : "mt-3 sm:grid-cols-2")}>
          {step && <p className="-mt-2 mb-1 text-[13px] text-[#1C1714]/50">Choose as many as you like</p>}
          {question.options?.map((option, index) => {
            const on = list.includes(option);
            return (
              <label key={option} className={cn(TILE[look], tileState(on))}>
                <input id={index === 0 ? id : undefined} type="checkbox" checked={on} onChange={() => onChange(on ? list.filter((item) => item !== option) : [...list, option])} className={step ? "sr-only" : "h-4 w-4 shrink-0 accent-[#82000D]"} />
                {step && <Key index={index} on={on} />}
                <span className="min-w-0 break-words">{option}</span>
              </label>
            );
          })}
        </div>
      );
    }

    case "dropdown":
      return (
        <select id={id} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} className={cn(step ? "mt-6 block min-h-14 w-full max-w-xl border border-[#82000D]/20 bg-white px-4 text-base text-[#1C1714] outline-none focus:border-[#82000D]" : FIELD.page, "appearance-auto")} {...common}>
          <option value="">Choose one</option>
          {question.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      );

    case "rating":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} {...common} className={cn("flex gap-1", step ? "mt-6" : "mt-2")}>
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
                className={cn("flex select-none items-center justify-center transition-transform duration-100 [touch-action:manipulation] active:scale-90", step ? "h-14 w-14" : "h-12 w-12")}
              >
                <Star size={step ? 36 : 28} strokeWidth={1.5} className={cn("transition-colors duration-150", lit ? "fill-[#C49027] text-[#C49027]" : "text-[#1C1714]/25")} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      );

    case "scale":
      return (
        <div className={step ? "mt-6 max-w-2xl" : undefined}>
          <div role="radiogroup" aria-labelledby={`${id}-label`} {...common} className={cn("grid grid-cols-6 gap-1.5 sm:grid-cols-11", !step && "mt-3")}>
            {Array.from({ length: 11 }, (_, score) => (
              <button
                key={score}
                id={score === 0 ? id : undefined}
                type="button"
                role="radio"
                aria-checked={value === score}
                onClick={() => onChange(score)}
                className={cn(
                  "flex select-none items-center justify-center border text-[14px] tabular-nums transition-[background-color,border-color,color,transform] duration-150 [touch-action:manipulation] active:scale-95",
                  step ? "h-14" : "h-12",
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
        <div className={cn("flex min-w-0 items-end", step ? "mt-6 max-w-xl gap-3" : "mt-3")}>
          <select aria-label="Currency" value={currency} onChange={(event) => onChange({ ...money, currency: event.target.value })} className={cn("shrink-0 text-base text-[#1C1714] outline-none focus:border-[#82000D]", step ? "min-h-12 border border-[#82000D]/20 bg-white px-3" : "min-h-12 border border-r-0 border-[#82000D]/15 bg-[#F3EFE9] px-3")}>
            {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
          <input
            id={id}
            type="text"
            inputMode="decimal"
            enterKeyHint={step ? "next" : undefined}
            autoComplete="off"
            placeholder="45,000,000"
            value={String(money.amount ?? "")}
            onChange={(event) => onChange({ currency, amount: grouped(event.target.value) })}
            className={cn(FIELD[look], "mt-0 tabular-nums")}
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
          placeholder={step && question.type !== "date" ? "Type your answer here…" : undefined}
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
          className={cn(FIELD[look], question.type === "date" && (step ? "max-w-xs text-xl" : "min-h-12"))}
          {...common}
        />
      );
    }
  }
}
