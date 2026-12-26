import type { Locale } from "./config";
import enAuth from "./locales/en/auth.json";
import enCommon from "./locales/en/common.json";
import enDashboard from "./locales/en/dashboard.json";
import enNav from "./locales/en/nav.json";
import enQuickSearch from "./locales/en/quickSearch.json";
import enRepoDetail from "./locales/en/repoDetail.json";
import enRepositories from "./locales/en/repositories.json";
import enSearch from "./locales/en/search.json";
import enSecurity from "./locales/en/security.json";
import enSettings from "./locales/en/settings.json";
import enUsers from "./locales/en/users.json";
import koAuth from "./locales/ko/auth.json";
import koCommon from "./locales/ko/common.json";
import koDashboard from "./locales/ko/dashboard.json";
import koNav from "./locales/ko/nav.json";
import koQuickSearch from "./locales/ko/quickSearch.json";
import koRepoDetail from "./locales/ko/repoDetail.json";
import koRepositories from "./locales/ko/repositories.json";
import koSearch from "./locales/ko/search.json";
import koSecurity from "./locales/ko/security.json";
import koSettings from "./locales/ko/settings.json";
import koUsers from "./locales/ko/users.json";

// One JSON file per screen/area (this list is generated from the files in
// locales/en). Call useTranslations("<ns>"). Untranslated keys fall back to English.
export const en = {
  auth: enAuth,
  common: enCommon,
  dashboard: enDashboard,
  nav: enNav,
  quickSearch: enQuickSearch,
  repoDetail: enRepoDetail,
  repositories: enRepositories,
  search: enSearch,
  security: enSecurity,
  settings: enSettings,
  users: enUsers,
};
const ko = {
  auth: koAuth,
  common: koCommon,
  dashboard: koDashboard,
  nav: koNav,
  quickSearch: koQuickSearch,
  repoDetail: koRepoDetail,
  repositories: koRepositories,
  search: koSearch,
  security: koSecurity,
  settings: koSettings,
  users: koUsers,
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
