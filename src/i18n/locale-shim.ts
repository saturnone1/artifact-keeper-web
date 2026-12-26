import type { Locale } from "./config";

// Makes every locale-less date/number formatting call follow the app language
// (NEXT_LOCALE) instead of the browser/server default, so toLocaleString(),
// toLocaleDateString(), Intl.DateTimeFormat(undefined, ...) etc. all render
// ko-KR in Korean without touching each call site. Calls that pass an explicit
// locale are left alone. Installed once; the active locale is set per render
// by LocaleProvider.
const TAGS: Record<Locale, string> = { en: "en-US", ko: "ko-KR" };
let active: string | undefined;
let installed = false;

export function setActiveLocale(locale: Locale) {
  active = TAGS[locale];
  if (!installed) install();
}

type Fn = (this: unknown, ...args: unknown[]) => unknown;

function patchMethod(proto: object, name: string) {
  const original = (proto as Record<string, Fn>)[name];
  Object.defineProperty(proto, name, {
    configurable: true,
    writable: true,
    value: function (this: unknown, locales?: unknown, ...rest: unknown[]) {
      return original.call(this, locales ?? active, ...rest);
    },
  });
}

function patchCtor(name: "DateTimeFormat" | "NumberFormat" | "RelativeTimeFormat" | "ListFormat") {
  const Original = (Intl as unknown as Record<string, new (...a: unknown[]) => unknown>)[name];
  if (!Original) return;
  (Intl as unknown as Record<string, unknown>)[name] = new Proxy(Original, {
    construct(target, args, newTarget) {
      const [locales, ...rest] = args;
      return Reflect.construct(target, [locales ?? active, ...rest], newTarget);
    },
    apply(target, thisArg, args) {
      const [locales, ...rest] = args;
      return Reflect.apply(target, thisArg, [locales ?? active, ...rest]);
    },
  });
}

function install() {
  installed = true;
  patchMethod(Date.prototype, "toLocaleString");
  patchMethod(Date.prototype, "toLocaleDateString");
  patchMethod(Date.prototype, "toLocaleTimeString");
  patchMethod(Number.prototype, "toLocaleString");
  patchCtor("DateTimeFormat");
  patchCtor("NumberFormat");
  patchCtor("RelativeTimeFormat");
}
