import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Page Readiness Checker",
  description: "SitecoreAI Marketplace app: SEO, accessibility and AI-discoverability checks with AI-assisted fixes, right inside the Page Builder.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
