"use client";

import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import type { Locale } from "./config";
import { setActiveLocale } from "./locale-shim";

export function LocaleProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Record<string, unknown>;
  children: ReactNode;
}) {
  setActiveLocale(locale);
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages as never}
      onError={() => {}}
      getMessageFallback={({ namespace, key }) => (namespace ? `${namespace}.${key}` : key)}
    >
      {children}
    </NextIntlClientProvider>
  );
}
