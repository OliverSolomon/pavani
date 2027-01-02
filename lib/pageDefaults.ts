/**
 * Built-in copy the website shows until a list on a page is filled in Studio (or the workspace). It lives here, not in
 * the page component, so the on-page editor (app/api/admin/inline) can seed a never-saved list from the same text
 * before the first edit. Single fields fall back one by one in the page itself and need no seeding.
 */
export const ABOUT_STORY_PARAGRAPHS = [
  "Since 2009, Pavani Realty Co has been the definitive name in luxury real estate across Nairobi's most prestigious addresses. We've built our reputation on a foundation of excellence, discretion, and unwavering commitment to our clients' success.",
  "Our deep market knowledge, combined with a network of industry connections and a team of seasoned professionals, positions us uniquely to serve discerning buyers, sellers, and investors seeking the finest properties in Kenya's capital.",
];

export const ABOUT_CORE_VALUES = [
  { title: "Excellence", body: "We maintain the highest standards in every aspect of our business, from property selection to client service. Excellence is not a destination - it is our commitment to continuous improvement." },
  { title: "Integrity", body: "Transparency and honesty form the foundation of our relationships. We believe in full disclosure, fair dealing, and putting our clients' interests first in every transaction." },
  { title: "Expertise", body: "Our team brings decades of combined experience in luxury real estate. We leverage market insights, industry connections, and specialised knowledge to deliver exceptional results." },
];

export const ABOUT_WHY_US = [
  { title: "Market Expertise", body: "Deep knowledge of Nairobi's luxury real estate market, including pricing trends, neighbourhood dynamics, and investment opportunities." },
  { title: "Exclusive Network", body: "Access to off-market properties and a network of high-net-worth individuals, investors, and international clients." },
  { title: "White-Glove Service", body: "Personalised attention and discretion for every client. We handle all details so you can focus on finding your perfect property." },
  { title: "Proven Track Record", body: "A long history of successful transactions and a portfolio of satisfied clients from around the world." },
  { title: "Comprehensive Solutions", body: "From property search and negotiation to legal documentation and post-purchase support, we manage the entire process." },
  { title: "Local and Global Perspective", body: "We understand both the local Nairobi market and the needs of international clients seeking premium properties." },
];

/** List defaults by document type and field, for seeding (see the note above). */
export const LIST_DEFAULTS: Record<string, Record<string, unknown[]>> = {
  aboutPage: { storyParagraphs: ABOUT_STORY_PARAGRAPHS, coreValues: ABOUT_CORE_VALUES, whyUs: ABOUT_WHY_US },
};
