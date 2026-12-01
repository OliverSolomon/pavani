import type { Metadata, Viewport } from "next";
import { DialogHost } from "@/components/admin/Dialogs";
import { Montserrat } from "next/font/google";
import { requireAdmin } from "@/lib/auth/admin";
import "./studio.css";

const montserrat = Montserrat({ variable: "--font-geist-sans", subsets: ["latin"] });

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Pavani Design",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#1c1714", viewportFit: "cover" };

export default async function DesignStudioLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <html lang="en" className="dark">
      <body className={`${montserrat.variable} font-sans antialiased`}>{children}<DialogHost /></body>
    </html>
  );
}
