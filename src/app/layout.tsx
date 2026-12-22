import type { Metadata, Viewport } from "next";
import { Dela_Gothic_One, Figtree, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const display = Dela_Gothic_One({ weight: "400", subsets: ["latin"], variable: "--display" });
const body = Figtree({ subsets: ["latin"], variable: "--body" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--mono" });

export const metadata: Metadata = {
  title: "Left Hanging",
  description: "Raise your hand. Twelve departments will arrange a high five. Please keep your arm up.",
};
export const viewport: Viewport = { themeColor: "#2340e0" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
