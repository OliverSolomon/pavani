"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { assignWork } from "@/app/admin/actions";
import Select from "@/components/admin/Select";

/** Who follows up this lead. The person chosen is notified and sees it under "Assigned to you". */
export default function LeadAssign({ leadId, assignedTo, people }: { leadId: string; assignedTo: string | null; people: { email: string; name: string }[] }) {
  const [value, setValue] = useState(assignedTo ?? "");
  const [pending, start] = useTransition();
  // Someone who lost Leads access keeps showing, so the current owner is never silently hidden.
  const known = people.some((person) => person.email === assignedTo);
  const options = [
    { value: "", label: "Unassigned" },
    ...(assignedTo && !known ? [{ value: assignedTo, label: assignedTo }] : []),
    ...people.map((person) => ({ value: person.email, label: person.name })),
  ];

  function change(email: string) {
    const before = value;
    setValue(email);
    start(async () => {
      const result = await assignWork("lead", leadId, email || null);
      if (!result.ok) {
        setValue(before);
        toast.error(result.error);
      } else toast.success(email ? `Given to ${people.find((person) => person.email === email)?.name ?? email}` : "Unassigned");
    });
  }

  return <Select value={value} onChange={change} options={options} label="Assigned to" disabled={pending} />;
}
