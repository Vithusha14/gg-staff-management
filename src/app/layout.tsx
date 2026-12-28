import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { ImpersonationBoundary } from "@/components/auth/impersonation-banner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Authenticated pages are dynamic. Prefetching every sidebar link would render them all on each view. */
export const prefetch = "force-disabled";

export const metadata: Metadata = {
  title: "Global Guidance Staff Management Portal",
  description: "Secure staff management portal for Global Guidance.",
  appleWebApp: { capable: true, title: "Global Guidance" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <Script
          id="theme-bootstrap"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `try{var theme=localStorage.getItem("gg-theme");if(theme!=="light"&&theme!=="dark"){theme="light";localStorage.setItem("gg-theme",theme)}document.documentElement.dataset.theme=theme}catch(error){document.documentElement.dataset.theme="light"}`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col"><ImpersonationBoundary>{children}</ImpersonationBoundary></body>
    </html>
  );
}
