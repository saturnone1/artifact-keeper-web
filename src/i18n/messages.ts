import type { Locale } from "./config";
import enAccessTokens from "./locales/en/accessTokens.json";
import enAgeGate from "./locales/en/ageGate.json";
import enAnalytics from "./locales/en/analytics.json";
import enApprovals from "./locales/en/approvals.json";
import enAudit from "./locales/en/audit.json";
import enAuth from "./locales/en/auth.json";
import enBackups from "./locales/en/backups.json";
import enBuilds from "./locales/en/builds.json";
import enCallback from "./locales/en/callback.json";
import enChangePassword from "./locales/en/changePassword.json";
import enCommon from "./locales/en/common.json";
import enCuration from "./locales/en/curation.json";
import enDashboard from "./locales/en/dashboard.json";
import enDownloads from "./locales/en/downloads.json";
import enDt from "./locales/en/dt.json";
import enDynamic from "./locales/en/dynamic.json";
import enExceptions from "./locales/en/exceptions.json";
import enFormatHandlers from "./locales/en/formatHandlers.json";
import enGroups from "./locales/en/groups.json";
import enHealthBadge from "./locales/en/healthBadge.json";
import enLayoutMisc from "./locales/en/layoutMisc.json";
import enLicensePolicies from "./locales/en/licensePolicies.json";
import enLifecycle from "./locales/en/lifecycle.json";
import enLogin from "./locales/en/login.json";
import enMcp from "./locales/en/mcp.json";
import enMigration from "./locales/en/migration.json";
import enMisc from "./locales/en/misc.json";
import enMonitoring from "./locales/en/monitoring.json";
import enNav from "./locales/en/nav.json";
import enPackage from "./locales/en/package.json";
import enPackages from "./locales/en/packages.json";
import enPeers from "./locales/en/peers.json";
import enPermissions from "./locales/en/permissions.json";
import enPlugins from "./locales/en/plugins.json";
import enProfile from "./locales/en/profile.json";
import enPromotionRules from "./locales/en/promotionRules.json";
import enQualityChecks from "./locales/en/qualityChecks.json";
import enQualityGates from "./locales/en/qualityGates.json";
import enQuickSearch from "./locales/en/quickSearch.json";
import enRateLimits from "./locales/en/rateLimits.json";
import enReplication from "./locales/en/replication.json";
import enRepoDetail from "./locales/en/repoDetail.json";
import enRepositories from "./locales/en/repositories.json";
import enSearch from "./locales/en/search.json";
import enSecurity from "./locales/en/security.json";
import enServiceAccounts from "./locales/en/serviceAccounts.json";
import enSettings from "./locales/en/settings.json";
import enSetup from "./locales/en/setup.json";
import enSetupSteps from "./locales/en/setupSteps.json";
import enSigning from "./locales/en/signing.json";
import enStaging from "./locales/en/staging.json";
import enSyncPolicies from "./locales/en/syncPolicies.json";
import enSystemHealth from "./locales/en/systemHealth.json";
import enTelemetry from "./locales/en/telemetry.json";
import enUsers from "./locales/en/users.json";
import enValidation from "./locales/en/validation.json";
import enWebhooks from "./locales/en/webhooks.json";
import koAccessTokens from "./locales/ko/accessTokens.json";
import koAgeGate from "./locales/ko/ageGate.json";
import koAnalytics from "./locales/ko/analytics.json";
import koApprovals from "./locales/ko/approvals.json";
import koAudit from "./locales/ko/audit.json";
import koAuth from "./locales/ko/auth.json";
import koBackups from "./locales/ko/backups.json";
import koBuilds from "./locales/ko/builds.json";
import koCallback from "./locales/ko/callback.json";
import koChangePassword from "./locales/ko/changePassword.json";
import koCommon from "./locales/ko/common.json";
import koCuration from "./locales/ko/curation.json";
import koDashboard from "./locales/ko/dashboard.json";
import koDownloads from "./locales/ko/downloads.json";
import koDt from "./locales/ko/dt.json";
import koDynamic from "./locales/ko/dynamic.json";
import koExceptions from "./locales/ko/exceptions.json";
import koFormatHandlers from "./locales/ko/formatHandlers.json";
import koGroups from "./locales/ko/groups.json";
import koHealthBadge from "./locales/ko/healthBadge.json";
import koLayoutMisc from "./locales/ko/layoutMisc.json";
import koLicensePolicies from "./locales/ko/licensePolicies.json";
import koLifecycle from "./locales/ko/lifecycle.json";
import koLogin from "./locales/ko/login.json";
import koMcp from "./locales/ko/mcp.json";
import koMigration from "./locales/ko/migration.json";
import koMisc from "./locales/ko/misc.json";
import koMonitoring from "./locales/ko/monitoring.json";
import koNav from "./locales/ko/nav.json";
import koPackage from "./locales/ko/package.json";
import koPackages from "./locales/ko/packages.json";
import koPeers from "./locales/ko/peers.json";
import koPermissions from "./locales/ko/permissions.json";
import koPlugins from "./locales/ko/plugins.json";
import koProfile from "./locales/ko/profile.json";
import koPromotionRules from "./locales/ko/promotionRules.json";
import koQualityChecks from "./locales/ko/qualityChecks.json";
import koQualityGates from "./locales/ko/qualityGates.json";
import koQuickSearch from "./locales/ko/quickSearch.json";
import koRateLimits from "./locales/ko/rateLimits.json";
import koReplication from "./locales/ko/replication.json";
import koRepoDetail from "./locales/ko/repoDetail.json";
import koRepositories from "./locales/ko/repositories.json";
import koSearch from "./locales/ko/search.json";
import koSecurity from "./locales/ko/security.json";
import koServiceAccounts from "./locales/ko/serviceAccounts.json";
import koSettings from "./locales/ko/settings.json";
import koSetup from "./locales/ko/setup.json";
import koSetupSteps from "./locales/ko/setupSteps.json";
import koSigning from "./locales/ko/signing.json";
import koStaging from "./locales/ko/staging.json";
import koSyncPolicies from "./locales/ko/syncPolicies.json";
import koSystemHealth from "./locales/ko/systemHealth.json";
import koTelemetry from "./locales/ko/telemetry.json";
import koUsers from "./locales/ko/users.json";
import koValidation from "./locales/ko/validation.json";
import koWebhooks from "./locales/ko/webhooks.json";

// One JSON file per screen/area (this list is generated from the files in
// locales/en). Call useTranslations("<ns>"). Untranslated keys fall back to English.
export const en = {
  accessTokens: enAccessTokens,
  ageGate: enAgeGate,
  analytics: enAnalytics,
  approvals: enApprovals,
  audit: enAudit,
  auth: enAuth,
  backups: enBackups,
  builds: enBuilds,
  callback: enCallback,
  changePassword: enChangePassword,
  common: enCommon,
  curation: enCuration,
  dashboard: enDashboard,
  downloads: enDownloads,
  dt: enDt,
  dynamic: enDynamic,
  exceptions: enExceptions,
  formatHandlers: enFormatHandlers,
  groups: enGroups,
  healthBadge: enHealthBadge,
  layoutMisc: enLayoutMisc,
  licensePolicies: enLicensePolicies,
  lifecycle: enLifecycle,
  login: enLogin,
  mcp: enMcp,
  migration: enMigration,
  misc: enMisc,
  monitoring: enMonitoring,
  nav: enNav,
  package: enPackage,
  packages: enPackages,
  peers: enPeers,
  permissions: enPermissions,
  plugins: enPlugins,
  profile: enProfile,
  promotionRules: enPromotionRules,
  qualityChecks: enQualityChecks,
  qualityGates: enQualityGates,
  quickSearch: enQuickSearch,
  rateLimits: enRateLimits,
  replication: enReplication,
  repoDetail: enRepoDetail,
  repositories: enRepositories,
  search: enSearch,
  security: enSecurity,
  serviceAccounts: enServiceAccounts,
  settings: enSettings,
  setup: enSetup,
  setupSteps: enSetupSteps,
  signing: enSigning,
  staging: enStaging,
  syncPolicies: enSyncPolicies,
  systemHealth: enSystemHealth,
  telemetry: enTelemetry,
  users: enUsers,
  validation: enValidation,
  webhooks: enWebhooks,
};
const ko = {
  accessTokens: koAccessTokens,
  ageGate: koAgeGate,
  analytics: koAnalytics,
  approvals: koApprovals,
  audit: koAudit,
  auth: koAuth,
  backups: koBackups,
  builds: koBuilds,
  callback: koCallback,
  changePassword: koChangePassword,
  common: koCommon,
  curation: koCuration,
  dashboard: koDashboard,
  downloads: koDownloads,
  dt: koDt,
  dynamic: koDynamic,
  exceptions: koExceptions,
  formatHandlers: koFormatHandlers,
  groups: koGroups,
  healthBadge: koHealthBadge,
  layoutMisc: koLayoutMisc,
  licensePolicies: koLicensePolicies,
  lifecycle: koLifecycle,
  login: koLogin,
  mcp: koMcp,
  migration: koMigration,
  misc: koMisc,
  monitoring: koMonitoring,
  nav: koNav,
  package: koPackage,
  packages: koPackages,
  peers: koPeers,
  permissions: koPermissions,
  plugins: koPlugins,
  profile: koProfile,
  promotionRules: koPromotionRules,
  qualityChecks: koQualityChecks,
  qualityGates: koQualityGates,
  quickSearch: koQuickSearch,
  rateLimits: koRateLimits,
  replication: koReplication,
  repoDetail: koRepoDetail,
  repositories: koRepositories,
  search: koSearch,
  security: koSecurity,
  serviceAccounts: koServiceAccounts,
  settings: koSettings,
  setup: koSetup,
  setupSteps: koSetupSteps,
  signing: koSigning,
  staging: koStaging,
  syncPolicies: koSyncPolicies,
  systemHealth: koSystemHealth,
  telemetry: koTelemetry,
  users: koUsers,
  validation: koValidation,
  webhooks: koWebhooks,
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
