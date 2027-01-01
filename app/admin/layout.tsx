import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter, Montserrat } from "next/font/google";
import { DialogHost } from "@/components/admin/Dialogs";
import "../(site)/globals.css";

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"] });
/**
 * The workspace reads in Inter: made for screens, with a tall x-height, open letter shapes and tabular figures, so
 * long days of lists, tables and forms stay easy on the eyes. Cormorant and Montserrat stay loaded only for previews
 * of the public website (articles, designs), which keep the site's own typefaces.
 */
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Pavani Workspace", template: "%s · Pavani Workspace" },
  applicationName: "Pavani Workspace",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Pavani", statusBarStyle: "black-translucent" },
  // Its own icon, so the workspace tab is never mistaken for the public website's.
  icons: {
    icon: [{ url: "/admin-icons/favicon-48.png", sizes: "48x48", type: "image/png" }],
    shortcut: "/admin-icons/favicon-48.png",
    apple: "/admin-icons/apple-touch-icon.png",
  },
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
      <body className={`${cormorant.variable} ${montserrat.variable} ${inter.variable} admin-root min-h-dvh bg-[#1c1714] text-[#faf8f4] antialiased`}>
        {children}
        <DialogHost />
      </body>
    </html>
  );
}
