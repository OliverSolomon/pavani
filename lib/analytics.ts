/**
 * Google Analytics 4 for the public website, with Google Consent Mode v2.
 *
 * Every consent signal starts as "denied" before the tag loads, so Google only receives cookieless
 * pings and nothing identifying is stored until the visitor accepts on the cookie banner
 * (components/site/Analytics.tsx). The choice is kept in this browser under CONSENT_STORAGE_KEY.
 *
 * The measurement ID can be swapped without a code change by setting NEXT_PUBLIC_GA4_ID in Vercel
 * (it is read at build time); set it to "off" to remove the tag.
 */
const configured = process.env.NEXT_PUBLIC_GA4_ID?.trim();
export const GA4_MEASUREMENT_ID = configured === "off" ? "" : configured || "G-FHBH47LS2E";

export const CONSENT_STORAGE_KEY = "pavani-consent";

/** Fired on window when an enquiry or form is sent; the analytics component turns it into generate_lead. */
export const LEAD_EVENT = "pavani:lead";

export type ConsentChoice = "granted" | "denied";
export type LeadDetail = { source: "enquiry_form" | "form"; intent?: string; listing?: string; form?: string };

export const consentState = (choice: ConsentChoice) => ({
  ad_storage: choice,
  ad_user_data: choice,
  ad_personalization: choice,
  analytics_storage: choice,
});

/**
 * Runs inline in <head>, before gtag.js: sets the denied defaults, re-applies a choice the visitor
 * already made on an earlier visit, then configures GA4.
 */
export function gtagBootstrap(id: string) {
  const denied = JSON.stringify({ ...consentState("denied"), wait_for_update: 500 });
  const granted = JSON.stringify(consentState("granted"));
  return [
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}",
    `gtag('consent','default',${denied});`,
    `try{if(localStorage.getItem(${JSON.stringify(CONSENT_STORAGE_KEY)})==='granted')gtag('consent','update',${granted});}catch(e){}`,
    "gtag('js',new Date());",
    `gtag('config',${JSON.stringify(id)});`,
  ].join("");
}

/** Reports a sent enquiry. Safe to call anywhere on the client; does nothing without the tag. */
export function trackLead(detail: LeadDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<LeadDetail>(LEAD_EVENT, { detail }));
}
