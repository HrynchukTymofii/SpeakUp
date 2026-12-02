import type { Metadata, Viewport } from "next";
import { Inter, Lexend, Manrope, Outfit, Red_Hat_Display } from "next/font/google";
import { Boot } from "@/components/funnel/Boot";
import { FunnelSwitcher } from "@/components/funnel/FunnelSwitcher";
import "@/styles/globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
});

/** The v2-graphite and v2-violet looks' fonts (styles/theme-*.css). Not preloaded: only those funnels use them. */
const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
  weight: ["500", "600", "700", "800"],
  preload: false,
});
const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-outfit",
  weight: ["300", "400", "500", "600", "700"],
  preload: false,
});

/** The v3 funnels' headline fonts (styles/theme-v3-*.css): Red Hat Display for The Moment, Lexend for The Gap. */
const redHat = Red_Hat_Display({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-redhat",
  weight: ["600", "700", "800"],
  preload: false,
});
const lexend = Lexend({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-lexend",
  weight: ["500", "600", "700"],
  preload: false,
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
    <html
      lang="en"
      className={`${inter.variable} ${manrope.variable} ${outfit.variable} ${redHat.variable} ${lexend.variable}`}
      suppressHydrationWarning
    >
      <body>
        <div className="app-column">{children}</div>
        <Boot />
        <FunnelSwitcher />
      </body>
    </html>
  );
}
