"use client";

import { useState } from "react";
import Select, { type SelectOption } from "./Select";

/** The themed Select inside a plain HTML form: the choice is posted as a hidden field. */
export default function FormSelect({ name, defaultValue, options, label, className, size }: { name: string; defaultValue: string; options: SelectOption[]; label: string; className?: string; size?: "sm" | "md" }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div className={className}>
      <input type="hidden" name={name} value={value} />
      <Select value={value} onChange={setValue} options={options} label={label} size={size} />
    </div>
  );
}
