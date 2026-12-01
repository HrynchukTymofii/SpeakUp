import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Boot } from "@/components/funnel/Boot";
import { FunnelSwitcher } from "@/components/funnel/FunnelSwitcher";
import "@/styles/globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: { default: "Unmuted · You’re smarter than you sound", template: "%s · Unmuted" },
  description: "A 3-minute quiz: find out how you sound to others and get a daily voice plan.",
  applicationName: "Unmuted",
  formatDetection: { telephone: false, email: false, address: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F5F5F4",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <div className="app-column">{children}</div>
        <Boot />
        <FunnelSwitcher />
      </body>
    </html>
  );
}
