import type { Locale } from "./config";
import enCommon from "./locales/en/common.json";
import enNav from "./locales/en/nav.json";
import enAuth from "./locales/en/auth.json";
import enDashboard from "./locales/en/dashboard.json";
import koCommon from "./locales/ko/common.json";
import koNav from "./locales/ko/nav.json";
import koAuth from "./locales/ko/auth.json";
import koDashboard from "./locales/ko/dashboard.json";

// One JSON file per screen/area. To localize another screen: add
// locales/{en,ko}/<ns>.json, register it in both maps below, and call
// useTranslations("<ns>"). Anything not translated falls back to English.
export const en = {
  common: enCommon,
  nav: enNav,
  auth: enAuth,
  dashboard: enDashboard,
};
const ko = {
  common: koCommon,
  nav: koNav,
  auth: koAuth,
  dashboard: koDashboard,
};

export type Messages = typeof en;
type Tree = { [key: string]: string | Tree };

function merge(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] =
      typeof v === "object" && typeof b === "object" ? merge(b, v) : (v as string | Tree);
  }
  return out;
}

const catalogs: Record<Locale, Tree> = {
  en: en as unknown as Tree,
  ko: merge(en as unknown as Tree, ko as unknown as Tree),
};

export function getMessages(locale: Locale): Tree {
  return catalogs[locale];
}
