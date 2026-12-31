import type { Metadata } from "next";
import { headers } from "next/headers";
import { Providers } from "@/providers";
import { Toaster } from "@/components/ui/sonner";
import { NONCE_HEADER } from "@/lib/security-headers";
import { localeFromCookieHeader } from "@/i18n/config";
import { getMessages } from "@/i18n/messages";
import { LocaleProvider } from "@/i18n/locale-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "LIG Artifact Keeper",
  icons: process.env.NEXT_PUBLIC_LIG_ARTWORK === "true"
    ? { icon: "/brand/lig/private/favicon.ico" }
    : { icon: ["/favicon.ico", "/icon.png"], apple: "/apple-icon.png" },
  description:
    "LIG internal artifact registry for managing software packages across multiple formats.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Per-request CSP nonce set by the middleware. Reading `headers()` also
  // opts every route into dynamic rendering, which nonce-based CSP requires:
  // Next.js stamps the nonce onto framework scripts during SSR only.
  const requestHeaders = await headers();
  const nonce = requestHeaders.get(NONCE_HEADER) ?? undefined;
  // Locale comes from the NEXT_LOCALE cookie (no URL prefix); English default.
  const locale = localeFromCookieHeader(requestHeaders.get("cookie"));
  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <LocaleProvider locale={locale} messages={getMessages(locale)}>
          <Providers nonce={nonce}>{children}</Providers>
          <Toaster />
        </LocaleProvider>
      </body>
    </html>
  );
}
