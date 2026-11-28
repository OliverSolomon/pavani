import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Montserrat } from "next/font/google";
import { DialogHost } from "@/components/admin/Dialogs";
import "../(site)/globals.css";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Pavani Workspace",
  applicationName: "Pavani Workspace",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Pavani", statusBarStyle: "black-translucent" },
  icons: { apple: "/admin-icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#1c1714",
  colorScheme: "dark",
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${cormorant.variable} ${montserrat.variable} admin-root min-h-dvh bg-[#1c1714] font-sans text-[#faf8f4] antialiased`}>
        {children}
        <DialogHost />
      </body>
    </html>
  );
}
