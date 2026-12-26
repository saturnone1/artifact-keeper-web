import { vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { en } from "./messages";
import { setActiveLocale } from "./locale-shim";

// Pin date/number formatting to English so assertions do not depend on the
// machine locale.
setActiveLocale("en");

// Tests render components without a NextIntlClientProvider. Resolve
// useTranslations against the English catalog so assertions on the original
// English UI text keep working.
type Tree = { [k: string]: string | Tree };

function lookup(path: string): string | undefined {
  let cur: string | Tree | undefined = en as unknown as Tree;
  for (const part of path.split(".")) {
    if (typeof cur !== "object" || cur === null) return undefined;
    cur = cur[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

function fill(msg: string, values?: Record<string, unknown>) {
  return msg.replace(/\{(\w+)\}/g, (_, k) => String(values?.[k] ?? `{${k}}`));
}

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (ns?: string) => {
    const t = (key: string, values?: Record<string, unknown>) => {
      const msg = lookup(ns ? `${ns}.${key}` : key);
      return msg === undefined ? (ns ? `${ns}.${key}` : key) : fill(msg, values);
    };
    t.has = (key: string) => lookup(ns ? `${ns}.${key}` : key) !== undefined;
    t.rich = (key: string, values?: Record<string, unknown>) => {
      const msg = lookup(ns ? `${ns}.${key}` : key) ?? key;
      const out: ReactNode[] = [];
      const re = /<(\w+)>(.*?)<\/\1>/g;
      let last = 0;
      let m: RegExpExecArray | null;
      let i = 0;
      while ((m = re.exec(msg))) {
        out.push(msg.slice(last, m.index));
        const fn = values?.[m[1]] as ((c: ReactNode) => ReactNode) | undefined;
        out.push(createElement("span", { key: i++ }, fn ? fn(m[2]) : m[2]));
        last = m.index + m[0].length;
      }
      out.push(msg.slice(last));
      return out;
    };
    return t;
  },
  NextIntlClientProvider: ({ children }: { children: ReactNode }) => children,
}));
