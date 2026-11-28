"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { PiArrowsClockwise, PiCopy, PiEye, PiEyeSlash } from "react-icons/pi";
import { MIN_PASSWORD_LENGTH, generatePassword, passwordProblem } from "@/lib/auth/passwords";

const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-[#1c1714] py-2 pl-3 pr-24 font-mono text-base outline-none focus:border-[#a8323c] sm:text-sm";
const ICON = "flex h-9 w-9 items-center justify-center text-white/55 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[#cea8aa]";

/**
 * A password an admin sets for someone else: type one or press Generate, show or hide it,
 * copy it to share privately. Shows the length rule as they type.
 */
export default function PasswordField({ value, onChange, label = "Password", autoFocus = false }: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const problem = value ? passwordProblem(value) : null;

  function generate() {
    onChange(generatePassword());
    setVisible(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Password copied");
    } catch {
      toast.error("Copy is blocked here. Select the password and copy it instead.");
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs text-white/55">{label}</label>
        <button type="button" onClick={generate} className="press inline-flex min-h-8 items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#cea8aa] hover:text-white">
          <PiArrowsClockwise size={13} aria-hidden="true" /> Generate
        </button>
      </div>
      <div className="relative mt-1">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
          autoComplete="new-password"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={autoFocus}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-hint`}
          className={FIELD}
        />
        <div className="absolute inset-y-0 right-1 flex items-center">
          <button type="button" onClick={() => setVisible((shown) => !shown)} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} className={ICON}>
            {visible ? <PiEyeSlash size={17} aria-hidden="true" /> : <PiEye size={17} aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => void copy()} disabled={!value} aria-label="Copy password" className={`${ICON} disabled:opacity-30`}>
            <PiCopy size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      <p id={`${id}-hint`} className={`mt-1 text-[11px] ${problem ? "text-[#f0a08a]" : "text-white/40"}`}>
        {problem ?? `At least ${MIN_PASSWORD_LENGTH} characters. Share it privately; they can change it on their Account page.`}
      </p>
    </div>
  );
}
