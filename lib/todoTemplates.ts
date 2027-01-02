import type { ChecklistItem } from "@/lib/todoShared";

/**
 * Starter set-ups for To-dos, like the Forms templates. Picking one makes an ordinary category the team owns and
 * edits. To-dos keep the checklist they were made with, so editing the category later never changes existing to-dos.
 * Kinds follow how Pavani works: Studio's project status (Off-Plan, On-Going, Ready) for listings, and the kind of
 * buyer for client work. Pavani sells; there are no rentals or property management here.
 */
export interface TodoTemplate {
  id: string;
  name: string;
  blurb: string;
  /** Key into the icon map in the To-dos set-up screen. */
  icon: string;
  color: string;
  kinds: string[];
  publishHint: boolean;
  checklist: ChecklistItem[];
}

const item = (id: string, label: string, type: ChecklistItem["type"], required = true, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({ id, label, type, required, kinds: [], ...extra });

export const TODO_TEMPLATES: TodoTemplate[] = [
  {
    id: "development-intake",
    name: "New development intake",
    blurb: "Take on a project from a developer and get everything the listing needs before it goes on the website.",
    icon: "buildings",
    color: "#a8323c",
    kinds: ["Off-Plan", "On-Going", "Ready"],
    publishHint: true,
    checklist: [
      item("developer", "Developer name and contact person", "text"),
      item("mandate", "Agency agreement or mandate signed", "check"),
      item("location", "Google Maps link to the site", "link"),
      item("units", "Unit types and sizes (bedrooms, sqm)", "text"),
      item("price", "Starting price (KSh or USD)", "number"),
      item("payment-plan", "Payment plan and deposit terms", "text", true, { kinds: ["Off-Plan", "On-Going"] }),
      item("handover", "Expected handover date", "date", true, { kinds: ["Off-Plan", "On-Going"] }),
      item("renders", "Renders and floor plans received", "check", true, { kinds: ["Off-Plan"] }),
      item("photos", "Photos of the finished units", "photos", true, { min: 10, kinds: ["Ready"] }),
      item("documents", "Title and approvals (NCA, NEMA) seen", "check"),
      item("amenities", "Amenities listed", "check"),
      item("description", "Short and in-depth description written", "check"),
      item("video", "YouTube video tour", "link", false),
    ],
  },
  {
    id: "private-viewing",
    name: "Private viewing",
    blurb: "Book a viewing or show-flat visit, confirm it with the client and the developer, and record how it went.",
    icon: "walk",
    color: "#6b8f71",
    kinds: ["In person", "Video call"],
    publishHint: false,
    checklist: [
      item("client", "Client name and phone", "text"),
      item("date", "Viewing date and time", "date"),
      item("access", "Developer or site manager confirmed access", "check", true, { kinds: ["In person"] }),
      item("call-link", "Video call link sent", "link", true, { kinds: ["Video call"] }),
      item("client-ok", "Client confirmed the day before", "check"),
      item("transport", "Pick-up or meeting point arranged", "text", false, { kinds: ["In person"] }),
      item("feedback", "Feedback after the viewing recorded", "text"),
    ],
  },
  {
    id: "photo-shoot",
    name: "Photo & video shoot",
    blurb: "Plan the shoot at a show flat or finished unit and deliver edited photos and the video tour.",
    icon: "camera",
    color: "#b5654a",
    kinds: ["Photos", "Photos and video", "Drone"],
    publishHint: false,
    checklist: [
      item("date", "Shoot date and time", "date"),
      item("access", "Access arranged with the developer", "check"),
      item("staged", "Unit cleaned and staged", "check"),
      item("photos", "Edited photos delivered", "photos", true, { min: 12 }),
      item("video", "Video tour link", "link", true, { kinds: ["Photos and video"] }),
      item("drone", "Drone footage link", "link", true, { kinds: ["Drone"] }),
      item("approved", "Developer approved the final set", "check", false),
    ],
  },
  {
    id: "lead-follow-up",
    name: "Follow up a buyer",
    blurb: "Turn an enquiry into a viewing: what they want, their budget and the next step.",
    icon: "handshake",
    color: "#d8c07a",
    kinds: ["Home buyer", "Investor", "Diaspora buyer"],
    publishHint: false,
    checklist: [
      item("client", "Client name, phone and country", "text"),
      item("called", "First call or WhatsApp made", "check"),
      item("budget", "Budget", "number"),
      item("areas", "Preferred areas (Westlands, Kilimani, Runda…)", "text", false),
      item("status", "Off-Plan, On-Going or Ready preferred", "text", false),
      item("yield", "Expected rental yield shared", "check", true, { kinds: ["Investor"] }),
      item("shared", "Matching listings sent", "check"),
      item("next", "Next step date", "date"),
    ],
  },
  {
    id: "diaspora-due-diligence",
    name: "Buyer due diligence",
    blurb: "Walk a buyer, often abroad, through title search, the sale agreement and the payment plan.",
    icon: "clipboard",
    color: "#3f6fb5",
    kinds: ["Local buyer", "Diaspora buyer"],
    publishHint: false,
    checklist: [
      item("unit", "Unit and price agreed", "text"),
      item("reservation", "Reservation form and booking fee received", "check"),
      item("kyc", "Buyer ID or passport and KRA PIN received", "check"),
      item("title", "Title search done", "check"),
      item("lawyer", "Buyer's advocate appointed", "text"),
      item("agreement", "Sale agreement reviewed and signed", "check"),
      item("poa", "Power of attorney or remote signing arranged", "check", true, { kinds: ["Diaspora buyer"] }),
      item("payment-plan", "Payment plan schedule shared", "check"),
      item("deposit", "Deposit paid", "number"),
    ],
  },
  {
    id: "site-visit",
    name: "Site visit / progress check",
    blurb: "Visit a development under construction and send buyers an update with photos.",
    icon: "hardhat",
    color: "#f0a08a",
    kinds: ["Off-Plan", "On-Going"],
    publishHint: false,
    checklist: [
      item("date", "Visit date", "date"),
      item("stage", "Construction stage (floors, finishes)", "text"),
      item("photos", "Progress photos", "photos", true, { min: 6 }),
      item("handover", "Handover date still on track", "check"),
      item("update", "Update sent to buyers", "check"),
      item("listing", "Listing updated if anything changed", "check", false),
    ],
  },
];
