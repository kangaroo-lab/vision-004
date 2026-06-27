import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VISION-004",
  description: "AI Goal Navigation Platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body style={{ color: "var(--text)" }}>
        <div className="app-wrapper">
          {children}
        </div>
      </body>
    </html>
  );
}
