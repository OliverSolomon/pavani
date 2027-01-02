import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { legalDate, type LegalDocument } from "@/lib/legal";

type SiteSettings = ComponentProps<typeof Footer>["settings"];

/** Turns the contact email, the ODPC address and "Privacy Policy" in the copy into links. */
function rich(text: string, email: string): ReactNode[] {
  return text.split(/(\{email\}|www\.odpc\.go\.ke|Privacy Policy)/g).map((part, i) => {
    if (part === "{email}") return <a key={i} href={`mailto:${email}`} className="text-[#82000D] underline underline-offset-2 hover:text-[#C49027]">{email}</a>;
    if (part === "www.odpc.go.ke") return <a key={i} href="https://www.odpc.go.ke" target="_blank" rel="noopener noreferrer" className="text-[#82000D] underline underline-offset-2 hover:text-[#C49027]">{part}</a>;
    if (part === "Privacy Policy") return <Link key={i} href="/privacy" className="text-[#82000D] underline underline-offset-2 hover:text-[#C49027]">{part}</Link>;
    return part;
  });
}

/** A bullet may open with "Label: " to bold the label. */
function bullet(text: string, email: string) {
  const match = /^([^:]{2,60}): (.+)$/.exec(text);
  if (!match) return rich(text, email);
  return (
    <>
      <strong className="font-semibold text-[#1C1714]">{match[1]}:</strong> {rich(match[2], email)}
    </>
  );
}

export default function LegalPage({ doc, settings, email }: { doc: LegalDocument; settings?: SiteSettings; email: string }) {
  const p = "text-[15px] leading-[1.8] text-[#1C1714]/80 mb-4";
  return (
    <main className="min-h-screen bg-[#FAF8F4] text-[#1C1714]">
      <Navbar settings={settings} />
      <section className="pt-32 pb-10 px-6 lg:px-16">
        <div className="max-w-[760px] mx-auto">
          <p className="eyebrow mb-4">Legal</p>
          <h1 className="text-4xl md:text-5xl font-serif font-normal leading-tight mb-4">{doc.title}</h1>
          <p className="text-[11px] tracking-[0.2em] uppercase text-[#7A7068]">
            Last updated <time dateTime={doc.updated}>{legalDate(doc.updated)}</time>
          </p>
        </div>
      </section>
      <article className="px-6 lg:px-16 pb-24">
        <div className="max-w-[760px] mx-auto">
          {doc.intro.map((text, i) => (
            <p key={i} className={p}>{rich(text, email)}</p>
          ))}
          {doc.sections.map((section) => (
            <section key={section.heading} className="mt-10">
              <h2 className="text-2xl md:text-[1.75rem] font-serif font-normal text-[#82000D] mb-4">{section.heading}</h2>
              {section.body?.map((text, i) => (
                <p key={i} className={p}>{rich(text, email)}</p>
              ))}
              {section.bullets?.length ? (
                <ul className="list-disc ps-5 space-y-2.5 mb-4 marker:text-[#C49027]">
                  {section.bullets.map((text, i) => (
                    <li key={i} className="text-[15px] leading-[1.8] text-[#1C1714]/80">{bullet(text, email)}</li>
                  ))}
                </ul>
              ) : null}
              {section.after?.map((text, i) => (
                <p key={i} className={p}>{rich(text, email)}</p>
              ))}
            </section>
          ))}
        </div>
      </article>
      <Footer settings={settings} />
    </main>
  );
}
