import { NextResponse } from "next/server";
import { getEnquiryInbox } from "@/lib/enquiryInbox";
import { escapeHtml, mailer, mailFrom } from "@/lib/mail/sender";
import { cleanAttribution, cleanPath, cleanSlug, clip, recordLead, withinRateLimit } from "@/lib/leads";

/** The website's enquiry types, keyed by what the contact form sends. */
const SUBJECTS: Record<string, string> = {
  general: "General enquiry",
  viewing: "Viewing request",
  offer: "Offer on a property",
  investment: "Investment analysis request",
};

const LABELS: Record<string, string> = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  listing: "Property",
  message: "Message",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FAILED = "We could not send that request. Please WhatsApp or call us instead.";

/**
 * Website enquiries. The lead is saved to the database and emailed to the Pavani inbox;
 * the enquiry succeeds if either works, so one outage cannot lose it.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const kind = SUBJECTS[String(body.kind ?? "")] ? String(body.kind) : "general";

    // Hidden from people, so only automated submissions fill it in.
    if (clip(body.website)) return NextResponse.json({ success: true });

    const payload: Record<string, string> = {};
    for (const key of Object.keys(LABELS)) {
      const value = clip(body[key], key === "message" ? 2000 : 200);
      if (value) payload[key] = value;
    }
    const { name, email, phone, message, listing } = payload;

    if (!name) return NextResponse.json({ error: "Please tell us your name." }, { status: 400 });
    if (!email || !EMAIL_RE.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    if (phone && phone.replace(/\D/g, "").length < 9) {
      return NextResponse.json({ error: "Enter a phone number including the country code." }, { status: 400 });
    }
    if (!(await withinRateLimit(request, "enquiry", 8))) {
      return NextResponse.json({ error: "Too many requests. Please WhatsApp or call us instead." }, { status: 429 });
    }

    const lead = await recordLead({
      kind,
      name,
      phone,
      email,
      message,
      listingTitle: listing,
      listingSlug: cleanSlug(body.listingSlug),
      path: cleanPath(body.path),
      marketingConsent: body.marketingConsent === true,
      attribution: cleanAttribution(body.attribution),
    });

    let emailed = false;
    const client = await mailer();
    if (!client) {
      console.error("No Mailtrap token is set (Integrations or MAILTRAP_API_KEY), so the enquiry was not emailed.");
    } else {
      try {
        const entries = Object.entries(payload);
        if (lead) entries.push(["Lead reference", lead.ref]);
        const rows = entries
          .map(
            ([key, value]) => `<tr>
              <td style="padding:8px 16px 8px 0;color:#7a7068;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;vertical-align:top;">${escapeHtml(LABELS[key] || key)}</td>
              <td style="padding:8px 0;color:#1c1714;font-size:15px;">${escapeHtml(value)}</td>
            </tr>`
          )
          .join("");
        await client.send({
          from: { email: mailFrom(), name: "Pavani Realty Co Website" },
          // Set in Studio → Settings → Contact Details → "Enquiry Emails Go To".
          to: await getEnquiryInbox(),
          // Hitting Reply in the inbox answers the client directly.
          reply_to: { email, name },
          subject: `${SUBJECTS[kind]}: ${name}`,
          text: [`${SUBJECTS[kind]}: ${name}`, "", ...entries.map(([key, value]) => `${LABELS[key] || key}: ${value}`), "", "Sent from the Pavani Realty Co website."].join("\n"),
          html: `<!doctype html><html><body>
            <div style="font-family:Helvetica,Arial,sans-serif;background:#faf8f4;padding:32px;">
              <div style="max-width:560px;margin:0 auto;background:#ffffff;padding:32px;border-top:3px solid #82000d;">
                <p style="margin:0 0 4px;color:#82000d;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;font-weight:700;">${escapeHtml(SUBJECTS[kind])}</p>
                <h1 style="margin:0 0 24px;font-size:22px;color:#1c1714;font-weight:400;">${escapeHtml(name)}</h1>
                <table style="width:100%;border-collapse:collapse;border-top:1px solid #ece6dd;">${rows}</table>
                <p style="margin:28px 0 0;font-size:12px;color:#7a7068;">Sent from the Pavani Realty Co website.</p>
              </div>
            </div></body></html>`,
          category: "enquiry",
        });
        emailed = true;
      } catch (error) {
        console.error("Enquiry email failed:", error);
      }
    }

    // A saved lead or a delivered email means the enquiry is safe.
    if (!lead && !emailed) return NextResponse.json({ error: FAILED }, { status: 503 });
    return NextResponse.json({ success: true, ref: lead?.ref });
  } catch (error) {
    console.error("Enquiry API error:", error);
    return NextResponse.json({ error: FAILED }, { status: 500 });
  }
}
