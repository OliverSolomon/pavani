/** Questionnaires and review forms. Safe to import on the client. */

export type QuestionType =
  | "short"
  | "paragraph"
  | "email"
  | "phone"
  | "number"
  | "money"
  | "choice"
  | "checkbox"
  | "dropdown"
  | "rating"
  | "scale"
  | "date"
  | "section";

export type ContactRole = "name" | "email" | "phone";

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  help?: string;
  required?: boolean;
  /** Choices for choice, checkbox and dropdown; currencies for money. */
  options?: string[];
  /** Marks name, email and phone answers so a response can become a lead. */
  role?: ContactRole;
}

/** "page": every question on one page, like Google Forms. "single": one question per screen, like Typeform. */
export type FormLayout = "page" | "single";

export interface FormSettings {
  confirmation?: string;
  layout?: FormLayout;
  /** The link name was typed by hand. Otherwise it follows the form's title. */
  customSlug?: boolean;
  /** Notify these people on each response. Empty means everyone with Leads access. */
  notify?: string[];
  /** Offer "Make a lead" on responses. */
  leadCapture?: boolean;
}

export type FormStatus = "draft" | "open" | "closed";
export type ResponseStatus = "new" | "reviewed" | "actioned" | "archived";

export interface FormTemplate {
  id: string;
  name: string;
  blurb: string;
  kind: "Review" | "Feedback" | "Intake" | "Requirements" | "Internal";
  title: string;
  description: string;
  questions: Omit<Question, "id">[];
  settings?: FormSettings;
}

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "short", label: "Short answer" },
  { value: "paragraph", label: "Paragraph" },
  { value: "choice", label: "Multiple choice" },
  { value: "checkbox", label: "Checkboxes" },
  { value: "dropdown", label: "Dropdown" },
  { value: "rating", label: "Star rating (1–5)" },
  { value: "scale", label: "Recommend scale (0–10)" },
  { value: "number", label: "Number" },
  { value: "money", label: "Price or budget" },
  { value: "date", label: "Date" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "section", label: "Section heading" },
];

export const FORM_LAYOUTS: { value: FormLayout; label: string; hint: string }[] = [
  { value: "page", label: "One page", hint: "Every question at once, like Google Forms" },
  { value: "single", label: "One at a time", hint: "A question per screen, like Typeform" },
];
export const layoutOf = (settings: FormSettings | null | undefined): FormLayout => (settings?.layout === "single" ? "single" : "page");

/** A readable link name from any text: lowercase letters, numbers and single hyphens. */
export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 72)
    .replace(/-$/, "");

export const FORM_STATUS_LABEL: Record<FormStatus, string> = { draft: "Draft", open: "Live", closed: "Closed" };
export const RESPONSE_STATUS_LABEL: Record<ResponseStatus, string> = { new: "New", reviewed: "Reviewed", actioned: "Actioned", archived: "Archived" };

/** The currencies a Pavani listing can be priced in (Sanity property.price.currency). */
export const CURRENCIES = ["KSh", "USD", "EUR", "GBP"];
export const DEFAULT_CURRENCIES = ["KSh", "USD"];

export const hasOptions = (type: QuestionType) => type === "choice" || type === "checkbox" || type === "dropdown";
export const canHoldContact = (type: QuestionType) => type === "short" || type === "email" || type === "phone";

/** Pavani's districts (lib/neighborhoods.ts), in the order buyers usually ask for them. */
const AREAS = ["Westlands", "Kilimani", "Lavington", "Kileleshwa", "Muthaiga", "Runda", "Gigiri", "Karen", "Elsewhere in Nairobi", "Outside Nairobi"];
/** Property types from the Sanity property schema. */
const PROPERTY_TYPES = ["Apartment", "Penthouse", "Townhouse", "Villa", "Commercial", "Land", "Ranch", "Farm"];

const q = (label: string, type: QuestionType, extra: Partial<Omit<Question, "id" | "label" | "type">> = {}): Omit<Question, "id"> => ({
  label,
  type,
  required: false,
  ...(type === "money" ? { options: DEFAULT_CURRENCIES } : {}),
  ...extra,
});
const section = (label: string): Omit<Question, "id"> => ({ label, type: "section" });
const contact = [
  q("Your name", "short", { required: true, role: "name" }),
  q("Phone or WhatsApp", "phone", { required: true, role: "phone", help: "Include the country code if you are outside Kenya." }),
  q("Email", "email", { role: "email" }),
];

export const FORM_TEMPLATES: FormTemplate[] = [
  {
    id: "viewing-feedback",
    name: "Viewing feedback",
    kind: "Feedback",
    blurb: "Send after a viewing or show-unit visit to learn what landed and what happens next.",
    title: "How was your viewing?",
    description: "Thank you for viewing with Pavani. Two minutes of your thoughts helps us find the right home for you sooner.",
    questions: [
      ...contact,
      q("Which property or development did you see?", "short"),
      q("What did you view?", "choice", { options: ["A ready home", "A show unit", "An off-plan site", "A plot of land"] }),
      q("Overall, how did it feel?", "rating", { required: true }),
      q("How well did it match your brief?", "rating", { required: true }),
      q("What did you like most?", "checkbox", { options: ["Location", "Layout and space", "Finishes", "Natural light", "Views", "Amenities", "Security", "Price", "Developer reputation"] }),
      q("Anything that put you off?", "paragraph"),
      q("Where are you now?", "choice", { required: true, options: ["Ready to make an offer", "Want a second viewing", "Want to see similar options", "Need to discuss with family or partners", "Not for me"] }),
      q("How was your Pavani advisor?", "rating"),
    ],
    settings: { confirmation: "Thank you. Your advisor will be in touch about next steps.", leadCapture: true, layout: "single" },
  },
  {
    id: "stay-review",
    name: "Staycation guest review",
    kind: "Review",
    blurb: "After check-out from a furnished residence: a rating for each part of the stay, and permission to quote it.",
    title: "Tell us about your stay",
    description: "We hope you enjoyed your stay. Your review helps the owner and future guests.",
    questions: [
      contact[0],
      q("Which residence did you stay in?", "short", { required: true }),
      q("Overall stay", "rating", { required: true }),
      q("Cleanliness", "rating", { required: true }),
      q("Accuracy of the listing", "rating", { required: true }),
      q("Check-in and welcome", "rating"),
      q("Location and neighbourhood", "rating"),
      q("Power, water and Wi-Fi", "rating"),
      q("Value for money", "rating"),
      q("How likely are you to recommend a Pavani stay to a friend?", "scale", { required: true }),
      q("What made the stay special, or what should we fix?", "paragraph"),
      q("May we share your review on our website?", "choice", { required: true, options: ["Yes, with my first name", "Yes, anonymously", "No, keep it private"] }),
      q("Email for a returning-guest offer", "email", { role: "email" }),
    ],
    settings: { confirmation: "Thank you for staying with Pavani. We read every review.", layout: "single" },
  },
  {
    id: "seller-intake",
    name: "Seller or landlord intake",
    kind: "Intake",
    blurb: "Owners and developers describe the property or project they want to sell or let.",
    title: "List your property with Pavani",
    description: "Tell us about your property. A Pavani advisor will call to arrange a visit, a valuation and photography.",
    questions: [
      ...contact,
      section("The property"),
      q("What would you like to do?", "choice", { required: true, options: ["Sell", "Let long term", "Let as a furnished stay", "Market an off-plan development", "Not sure yet"] }),
      q("Property type", "dropdown", { required: true, options: PROPERTY_TYPES }),
      q("Area or estate", "dropdown", { required: true, options: AREAS }),
      q("Building, estate or road", "short"),
      q("Bedrooms", "number"),
      q("Plot or floor size", "short", { help: "For example 0.5 acres, or 280 m²." }),
      q("Stage", "choice", { options: ["Ready", "Under construction", "Off-plan"] }),
      section("Price and paperwork"),
      q("Asking price or monthly rent", "money"),
      q("Ownership documents", "choice", { options: ["Freehold title in my name", "Leasehold title", "Sectional title", "Share certificate (company owned)", "Transfer in progress", "Prefer to discuss"] }),
      q("When is it available?", "date"),
      q("Link to photos, a video or a brochure", "short"),
      q("Anything else we should know?", "paragraph"),
    ],
    settings: { confirmation: "Thank you. A Pavani advisor will call you within one working day.", leadCapture: true },
  },
  {
    id: "buyer-requirements",
    name: "Buyer or tenant requirements",
    kind: "Requirements",
    blurb: "Capture exactly what someone wants, here or abroad, before you shortlist.",
    title: "What are you looking for?",
    description: "Tell us what matters and we will shortlist homes and developments that fit, including ones not yet on the market.",
    questions: [
      ...contact,
      q("Where are you based?", "choice", { options: ["In Nairobi", "Elsewhere in Kenya", "Abroad"] }),
      section("The home"),
      q("Are you buying or renting?", "choice", { required: true, options: ["Buying to live in", "Buying to invest", "Renting", "Furnished short stay"] }),
      q("Ready or off-plan?", "choice", { options: ["Ready to move in", "Off-plan is fine", "Either"] }),
      q("Property type", "checkbox", { options: PROPERTY_TYPES }),
      q("Preferred areas", "checkbox", { options: AREAS }),
      q("Bedrooms", "dropdown", { options: ["Studio", "1", "2", "3", "4", "5+"] }),
      q("Must-haves", "checkbox", { options: ["DSQ", "Borehole", "Backup generator", "Lift", "Pool", "Gym", "Garden", "Gated community", "Pet friendly", "Furnished", "Near international schools"] }),
      section("Budget and timing"),
      q("Budget", "money", { required: true, help: "Purchase price, or monthly rent if renting." }),
      q("How will you pay?", "choice", { options: ["Cash", "Mortgage in Kenya", "Diaspora mortgage", "Developer payment plan", "Not sure yet"] }),
      q("When do you want to move or complete?", "date"),
      q("Anything else?", "paragraph"),
    ],
    settings: { confirmation: "Thank you. We will send you a shortlist soon.", leadCapture: true },
  },
  {
    id: "client-satisfaction",
    name: "Client satisfaction",
    kind: "Review",
    blurb: "After completion or handover: how Pavani did, and a testimonial if they are happy.",
    title: "How did we do?",
    description: "Congratulations on your new property. We would value a few minutes of honest feedback.",
    questions: [
      contact[0],
      q("Which property was it?", "short"),
      q("How likely are you to recommend Pavani?", "scale", { required: true }),
      q("Your advisor's knowledge of the market", "rating"),
      q("Speed and clarity of communication", "rating"),
      q("How smoothly the legal work and transfer went", "rating"),
      q("What could we have done better?", "paragraph"),
      q("A sentence we could quote", "paragraph", { help: "Optional. Only used if you allow it below." }),
      q("May we publish your words?", "choice", { required: true, options: ["Yes, with my name", "Yes, with my first name", "No"] }),
    ],
    settings: { confirmation: "Thank you for choosing Pavani.", layout: "single" },
  },
  {
    id: "scout-report",
    name: "Field scout report",
    kind: "Internal",
    blurb: "For the team: log a property or development found in the field, from a phone.",
    title: "Property found",
    description: "Log a property you found. It goes straight to the Pavani team.",
    questions: [
      q("Your name", "short", { required: true, role: "name" }),
      q("Property, building or development", "short", { required: true }),
      q("Area", "dropdown", { required: true, options: AREAS }),
      q("Map pin or directions", "short", { help: "Paste a Google Maps link if you can." }),
      q("Listing type", "choice", { required: true, options: ["For sale", "To let", "Off-plan project"] }),
      q("Property type", "dropdown", { options: PROPERTY_TYPES }),
      q("Owner, agent or caretaker phone", "phone", { role: "phone" }),
      q("Price or rent seen", "money"),
      q("Condition", "rating"),
      q("Notes", "paragraph"),
    ],
    settings: { confirmation: "Logged. Thank you." },
  },
];

export const newId = () => Math.random().toString(36).slice(2, 10);
export const withIds = (questions: Omit<Question, "id">[]): Question[] => questions.map((question) => ({ ...question, id: newId() }));

export type AnswerValue = string | string[] | number;
export type Answers = Record<string, AnswerValue>;
/** What the public form sends for a money question. */
export interface MoneyInput {
  amount?: string | number;
  currency?: string;
}

const moneyText = (currency: string, amount: number) => `${currency} ${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Checks answers against the questions. Returns cleaned answers or the first problem, naming the question. */
export function validateAnswers(questions: Question[], raw: Record<string, unknown>): { ok: true; answers: Answers } | { ok: false; error: string; field: string } {
  const answers: Answers = {};
  for (const question of questions) {
    if (question.type === "section") continue;
    let value = raw[question.id];
    if (question.type === "money" && value && typeof value === "object" && !Array.isArray(value)) {
      const money = value as MoneyInput;
      value = String(money.amount ?? "").trim() ? value : undefined;
    }
    const empty = value === undefined || value === null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length);
    if (empty) {
      if (question.required) return { ok: false, error: `Please answer “${question.label}”.`, field: question.id };
      continue;
    }
    switch (question.type) {
      case "checkbox": {
        const list = [...new Set((Array.isArray(value) ? value : [value]).map(String))].filter((item) => question.options?.includes(item));
        if (!list.length) {
          if (question.required) return { ok: false, error: `Choose at least one for “${question.label}”.`, field: question.id };
          break;
        }
        answers[question.id] = list;
        break;
      }
      case "choice":
      case "dropdown":
        if (!question.options?.includes(String(value))) return { ok: false, error: `Choose an option for “${question.label}”.`, field: question.id };
        answers[question.id] = String(value);
        break;
      case "rating":
      case "scale": {
        const number = Number(value);
        const [min, max] = question.type === "rating" ? [1, 5] : [0, 10];
        if (!Number.isInteger(number) || number < min || number > max) return { ok: false, error: `Pick a score for “${question.label}”.`, field: question.id };
        answers[question.id] = number;
        break;
      }
      case "number": {
        const number = Number(String(value).replace(/[, ]/g, ""));
        if (!Number.isFinite(number)) return { ok: false, error: `“${question.label}” must be a number.`, field: question.id };
        answers[question.id] = number;
        break;
      }
      case "money": {
        const money = (typeof value === "object" && !Array.isArray(value) ? value : { amount: value }) as MoneyInput;
        const amount = Number(String(money.amount ?? "").replace(/[, ]/g, ""));
        if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: `“${question.label}” must be an amount, like 45,000,000.`, field: question.id };
        const currencies = question.options?.length ? question.options : DEFAULT_CURRENCIES;
        const currency = currencies.includes(String(money.currency)) ? String(money.currency) : currencies[0];
        answers[question.id] = moneyText(currency, amount);
        break;
      }
      case "date":
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || Number.isNaN(Date.parse(String(value)))) return { ok: false, error: `Pick a date for “${question.label}”.`, field: question.id };
        answers[question.id] = String(value);
        break;
      case "email":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim())) return { ok: false, error: "Enter a valid email address.", field: question.id };
        answers[question.id] = String(value).trim().toLowerCase().slice(0, 200);
        break;
      case "phone":
        if (String(value).replace(/\D/g, "").length < 7) return { ok: false, error: "Enter a valid phone number.", field: question.id };
        answers[question.id] = String(value).trim().slice(0, 40);
        break;
      default:
        answers[question.id] = String(value).trim().slice(0, question.type === "paragraph" ? 5000 : 500);
    }
  }
  return { ok: true, answers };
}

/** One score per response, out of 5: star ratings as they are, 0–10 scales halved. */
export function responseScore(questions: Question[], answers: Answers) {
  const scores = questions.flatMap((question) => {
    const value = answers[question.id];
    if (typeof value !== "number") return [];
    if (question.type === "rating") return [value];
    if (question.type === "scale") return [value / 2];
    return [];
  });
  return scores.length ? Math.round((scores.reduce((sum, value) => sum + value, 0) / scores.length) * 10) / 10 : null;
}

export function answerText(question: Question, value: AnswerValue | undefined) {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (question.type === "rating") return `${"★".repeat(Number(value))}${"☆".repeat(Math.max(0, 5 - Number(value)))} (${value}/5)`;
  if (question.type === "scale") return `${value}/10`;
  if (question.type === "number" && typeof value === "number") return value.toLocaleString("en-US");
  return String(value);
}

/** The value of the answer marked with this contact role, if it is text. */
export function contactAnswer(questions: Question[], answers: Answers, role: ContactRole) {
  const question = questions.find((item) => item.role === role);
  const value = question ? answers[question.id] : undefined;
  return typeof value === "string" && value ? value : null;
}

export interface QuestionSummary {
  question: Question;
  count: number;
  /** Ratings and scales. */
  average: number | null;
  /** Ratings and scales: how many gave each score. Choices: how many chose each option. */
  counts: [string, number][];
}

/** Per-question summaries for the Responses tab. Archived responses are left out. */
export function summarise(questions: Question[], responses: { answers: Answers; status?: string }[]): QuestionSummary[] {
  const live = responses.filter((row) => row.status !== "archived");
  return questions
    .filter((question) => question.type === "rating" || question.type === "scale" || hasOptions(question.type))
    .map((question) => {
      const values = live.map((row) => row.answers?.[question.id]).filter((value) => value !== undefined && value !== null);
      if (question.type === "rating" || question.type === "scale") {
        const numbers = values.map(Number).filter(Number.isFinite);
        const range = question.type === "rating" ? [5, 4, 3, 2, 1] : [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
        return {
          question,
          count: numbers.length,
          average: numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null,
          counts: range.map((score) => [String(score), numbers.filter((value) => value === score).length] as [string, number]),
        };
      }
      const counts = new Map<string, number>((question.options ?? []).map((option) => [option, 0]));
      for (const value of values) for (const item of Array.isArray(value) ? value : [value]) counts.set(String(item), (counts.get(String(item)) ?? 0) + 1);
      return { question, count: values.length, average: null, counts: [...counts].sort((a, b) => b[1] - a[1]) };
    });
}

/** CSV text for the responses, one column per question. Excel-safe (formula prefixes neutralised). */
export function responsesCsv(questions: Question[], rows: { created_at: string; status: string; score: string | number | null; note?: string | null; answers: Answers }[]) {
  const asked = questions.filter((question) => question.type !== "section");
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = [["Submitted", "Status", "Score", ...asked.map((question) => question.label), "Team note"].map(cell).join(",")];
  for (const row of rows) {
    lines.push([new Date(row.created_at).toISOString(), RESPONSE_STATUS_LABEL[row.status as ResponseStatus] ?? row.status, row.score ?? "", ...asked.map((question) => answerText(question, row.answers?.[question.id])), row.note ?? ""].map(cell).join(","));
  }
  return `﻿${lines.join("\r\n")}`;
}
