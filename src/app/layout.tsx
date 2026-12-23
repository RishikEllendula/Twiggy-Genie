import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Twiggy Genie: order food by chatting",
  description: "Genie is Twiggy's AI agent. Tell it what you feel like; it finds safe dishes for your diet and allergies and orders after your yes.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#e8501a" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
