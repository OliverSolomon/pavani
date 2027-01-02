/**
 * The privacy policy (/privacy) and terms of use (/terms), in plain English.
 *
 * To change the wording, edit the text below and update the matching date: it is shown on the page and used as the
 * page's lastmod in the sitemap. "{email}" is replaced with the contact email from Studio → Contact Settings, so it
 * always matches the rest of the site. Keep the services list in step with what the site actually uses.
 */

export interface LegalSection {
  heading: string;
  /** Paragraphs, in order. */
  body?: string[];
  /** A bulleted list shown after the paragraphs. A bullet may start with "Label: " to bold the label. */
  bullets?: string[];
  /** Paragraphs shown after the list. */
  after?: string[];
}

export interface LegalDocument {
  title: string;
  /** ISO date, YYYY-MM-DD. */
  updated: string;
  intro: string[];
  sections: LegalSection[];
}

export const FALLBACK_CONTACT_EMAIL = "pavanirealtyco@gmail.com";

export const PRIVACY_POLICY: LegalDocument = {
  title: "Privacy Policy",
  updated: "2027-01-02",
  intro: [
    "Pavani Realty Co is a real estate agency in Nairobi. This page explains, in plain words, what we learn about you when you use this website, why, who helps us handle it, how long we keep it and what you can ask us to do with it.",
    "We handle personal data under Kenya's Data Protection Act, 2019. For this website we are the data controller: we decide what is collected and why.",
  ],
  sections: [
    {
      heading: "What we collect",
      bullets: [
        "Enquiry and viewing forms: your name, email address, phone number (if you give it), your message, the property you asked about, your answers to any of our forms, and whether you asked to receive property updates. We also note the page you sent it from and how you first found the site (the website that linked to us and any campaign tags in the link). That last part is kept in your own browser until you send something, and is only sent with your enquiry.",
        "WhatsApp taps: when you tap a WhatsApp button we record a short reference (such as PV-AB12), the page and property it was on, and how you found the site. It holds no name or number. The same reference is added to your WhatsApp message so we can tell which property you mean. Once you message us, your number and the conversation are handled by WhatsApp (Meta), and we keep the conversation with the rest of your enquiry.",
        "Newsletter: your email address. It is sent to our office inbox so we can add you to our updates.",
        "Comments on our articles: your name, email address, comment and rating. Comments are checked by us before they appear, and your email address is never shown.",
        "Spam protection: to stop automated abuse of our forms we keep a scrambled (one-way hashed) form of your internet address for no more than a day.",
        "Property view counts: we count how many times each listing is opened. The count is anonymous.",
      ],
      after: ["We do not ask for, and ask you not to send, identity numbers, bank details or other sensitive information through the website. We will ask for what a purchase needs later, in person or by a secure route."],
    },
    {
      heading: "Cookies and Google Analytics",
      body: [
        "We use Google Analytics (measurement ID G-FHBH47LS2E) to see which pages and listings help people find a home. It runs in Google's consent mode, and everything starts switched off.",
      ],
      bullets: [
        "Analytics cookies are only set after you press Accept on the cookie banner. If you press Decline, or have not chosen yet, no analytics or advertising cookies are stored.",
        "Before you choose, or after you decline, Google receives only basic cookieless signals (for example that a page was viewed). They carry no identifier and are not linked to you.",
        "Your choice is remembered in your browser. To change it, clear this site's data in your browser settings and the banner will ask again.",
        "If you pick a language other than English, Google's website translator is loaded, sets a small cookie (googtrans) to remember the language, and the text of the page you are on is sent to Google to be translated.",
        "The site also keeps, in your own browser, how you first arrived (see above) and a note that a WhatsApp tap was already counted. These are not sent anywhere unless you send an enquiry or tap WhatsApp.",
      ],
    },
    {
      heading: "How we use it",
      bullets: [
        "To answer your enquiry, arrange viewings and help you buy, sell or rent a property.",
        "To send you property updates, but only if you asked for them. You can stop them at any time.",
        "To understand which listings and pages are useful, and improve the website.",
        "To keep the website and our forms safe from spam and abuse.",
        "To meet our legal duties, for example keeping records of a completed sale.",
      ],
      after: ["We never sell your personal data, and we do not use it for automated decisions about you."],
    },
    {
      heading: "Who we share it with",
      body: ["We use a small number of trusted services to run the website. Each one only handles your data to provide its service to us:"],
      bullets: [
        "Sanity: stores the website's content, including article comments.",
        "Neon: the database that stores enquiries, form answers and WhatsApp references.",
        "Vercel: hosts the website.",
        "Mailtrap: delivers the website's emails, such as the copy of your enquiry sent to our team.",
        "Google: Analytics (as described above), the website translator, and our email inbox.",
        "WhatsApp (Meta): when you choose to message us on WhatsApp.",
      ],
      after: [
        "We share your details with a property's developer or owner only when it is needed to arrange a viewing or an offer you asked for, and only with your agreement. We may also share information where the law requires it.",
        "Some of these services store data outside Kenya, for example in the European Union or the United States. We only use providers that protect personal data to a standard comparable to Kenyan law, as the Data Protection Act requires.",
      ],
    },
    {
      heading: "How long we keep it",
      bullets: [
        "Enquiries, form answers and WhatsApp conversations: while we are helping you, and then for up to 24 months after our last contact, after which we delete them. Records of a completed sale or letting are kept for as long as Kenyan law requires.",
        "Newsletter: until you unsubscribe.",
        "Comments: for as long as the article is online, or until you ask us to remove yours.",
        "Spam protection data: no more than one day.",
        "Google Analytics: no longer than the retention period set in our Analytics account, which is at most 14 months.",
      ],
    },
    {
      heading: "Your rights",
      body: ["Under the Data Protection Act, 2019 you have the right to:"],
      bullets: [
        "Be informed: know what we hold about you and how it is used (this page).",
        "Access: ask for a copy of the personal data we hold about you.",
        "Correction: ask us to correct anything that is wrong or out of date.",
        "Deletion: ask us to delete your personal data when we no longer need it, or when we hold it unlawfully.",
        "Objection: object to how we use your data, including for property updates and marketing, which we will then stop.",
        "Withdraw consent: for example to analytics cookies or updates, at any time. It does not affect what was done before.",
      ],
      after: [
        "To use any of these rights, email us at {email}. We may ask you to confirm who you are before we act. We will respond as quickly as we can, and within the time limits set by the Data Protection (General) Regulations, 2021.",
        "If you are not happy with how we have handled your data, you can complain to the Office of the Data Protection Commissioner (ODPC) at www.odpc.go.ke.",
      ],
    },
    {
      heading: "Keeping it safe",
      body: [
        "Your data travels over encrypted connections and is stored with the providers above. Only members of our team who need it to help you can see your enquiry, and each of them signs in to our workspace with their own account.",
      ],
    },
    {
      heading: "Children",
      body: ["This website is meant for adults. We do not knowingly collect information about children under 18."],
    },
    {
      heading: "Changes and contact",
      body: [
        "If we change this policy we will update this page and the date at the top.",
        "Questions about your privacy? Email {email}, or write to Pavani Realty Co, Kofisi, Westlands, Nairobi, Kenya.",
      ],
    },
  ],
};

export const TERMS_OF_USE: LegalDocument = {
  title: "Terms of Use",
  updated: "2027-01-02",
  intro: ["These terms apply when you use the Pavani Realty Co website. By using it you agree to them. They are short on purpose."],
  sections: [
    {
      heading: "The website is for information",
      body: [
        "This website tells you about properties we market and about the Nairobi property market. Nothing on it is an offer, a contract or financial, legal or investment advice. Please take independent advice before you buy.",
      ],
    },
    {
      heading: "Listings and prices",
      bullets: [
        "Every listing is subject to availability. A property may be sold, let or withdrawn before the website is updated.",
        "Prices, payment plans, sizes, completion dates and features are given in good faith, often by the developer or owner, and can change without notice. We do not guarantee that they are accurate, complete or current.",
        "Photos, floor plans and artist's impressions are for illustration and may differ from the finished property.",
        "Prices shown in another currency are converted for guidance only. The price agreed in writing is the one that counts.",
      ],
      after: ["Please confirm all details with us, and in the sale or letting agreement, before making any decision or payment."],
    },
    {
      heading: "Using the website",
      body: [
        "Please do not misuse the website, for example by sending spam through our forms, trying to break into it or copying listings in bulk. The text, photos and design belong to Pavani Realty Co or the people who supplied them, and may not be reused without permission.",
        "Links to other websites are for convenience. We are not responsible for their content.",
      ],
    },
    {
      heading: "Liability",
      body: [
        "We work hard to keep the website accurate and available, but we cannot promise it will always be either. As far as the law allows, we are not liable for any loss that comes from relying on information on the website.",
      ],
    },
    {
      heading: "Privacy",
      body: ["How we handle your personal data is explained in our Privacy Policy."],
    },
    {
      heading: "Law and contact",
      body: [
        "These terms are governed by the laws of Kenya. We may update them from time to time; the date at the top shows when they last changed.",
        "Questions? Email {email}.",
      ],
    },
  ],
};

/** "2 January 2027" from an ISO date. */
export function legalDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
