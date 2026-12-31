import type { Metadata } from "next";
import { headers } from "next/headers";
import { Providers } from "@/providers";
import { Toaster } from "@/components/ui/sonner";
import { NONCE_HEADER } from "@/lib/security-headers";
import { localeFromCookieHeader } from "@/i18n/config";
import { getMessages } from "@/i18n/messages";
import { LocaleProvider } from "@/i18n/locale-provider";
import "./globals.css";

const description = "Mnemosyne is a private artifact registry for managing software packages across multiple formats.";

export const metadata: Metadata = {
  title: "Mnemosyne",
  description,
  openGraph: { title: "Mnemosyne", siteName: "Mnemosyne", description },
  icons: { icon: ["/favicon.ico", "/icon.png"], apple: "/apple-icon.png" },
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
