"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Wrench } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { useRepositories } from "@/hooks/use-repositories";
import { useAuth } from "@/providers/auth-provider";
import { maintenanceApi } from "@/lib/api/maintenance";
import type {
  LedgerBackfillResult,
  PackagesBackfillResult,
} from "@/lib/api/maintenance";
import { mutationErrorToast, toUserMessage } from "@/lib/error-utils";
import { QUERY_KEYS } from "@/lib/query-keys";
import { formatBytes } from "@/lib/utils";

/**
 * Admin maintenance card (#859) for the two idempotent repair actions backend
 * 1.10.0 added: the storage-ledger backfill (artifact-keeper#3650) and the
 * package-catalog backfill (artifact-keeper#3659, #3660). Both are one-shot
 * post-upgrade / post-restore actions, so they are deliberately manual buttons
 * behind a confirmation rather than anything automatic.
 *
 * Admin-only: the endpoints are admin-guarded server-side and the card renders
 * nothing for a non-admin, matching the gating on the surrounding settings
 * surfaces.
 */

/** Sentinel for "no repository scope" — Radix Select rejects an empty value. */
const ALL_REPOSITORIES = "__all__";

/**
 * Format a signed byte delta. `formatBytes` returns the "--" sentinel for
 * negative input (#348), so the sign is carried separately and the magnitude
 * formatted as usual.
 */
export function formatDriftBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return formatBytes(bytes);
  if (bytes === 0) return "0 B";
  return `${bytes < 0 ? "-" : "+"}${formatBytes(Math.abs(bytes))}`;
}

/** A labelled figure in the result summary grid. */
function ResultStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium tabular-nums">{value}</p>
    </div>
  );
}

/** Ledger totals plus the per-repository rows the backfill actually changed. */
function LedgerResultPanel({ result }: { result: LedgerBackfillResult }) {
  const t = useTranslations("settings");
  const drifted = result.repositories.filter((r) => r.drift_bytes !== 0);

  return (
    <div className="space-y-3 rounded-md border p-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <ResultStat
          label={t("repositoriesChecked_NtjU")}
          value={String(result.repositories_checked)}
        />
        <ResultStat
          label={t("repositoriesRepaired_ijLw")}
          value={String(result.repositories_repaired)}
        />
        <ResultStat
          label={t("repositoriesSkipped_kvRY")}
          value={String(result.repositories_skipped)}
        />
        <ResultStat
          label={t("totalDrift_r92M")}
          value={formatBytes(result.total_drift_bytes)}
        />
        <ResultStat
          label={t("headlineBefore_JELT")}
          value={formatBytes(result.before_total_storage_bytes)}
        />
        <ResultStat
          label={t("headlineAfter_X3Mf")}
          value={formatBytes(result.after_total_storage_bytes)}
        />
      </div>

      {drifted.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("noDriftDetectedEvery_QNHr")}
        </p>
      ) : (
        <div className="max-h-72 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("repository_MSOG")}</TableHead>
                <TableHead className="text-right">{t("before_dPOW")}</TableHead>
                <TableHead className="text-right">{t("after_ebpe")}</TableHead>
                <TableHead className="text-right">{t("hosted_h9Y1")}</TableHead>
                <TableHead className="text-right">{t("proxy_0c6j")}</TableHead>
                <TableHead className="text-right">OCI</TableHead>
                <TableHead className="text-right">{t("drift_SHb3")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {drifted.map((repo) => (
                <TableRow key={repo.repository_id}>
                  <TableCell className="font-medium">
                    {repo.repository_key}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {repo.before_total_bytes === null
                      ? "No ledger row"
                      : formatBytes(repo.before_total_bytes)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(repo.after_total_bytes)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(repo.after_hosted_bytes)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(repo.after_proxy_bytes)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatBytes(repo.after_oci_bytes)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDriftBytes(repo.drift_bytes)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/** Counts from a package-catalog backfill run. */
function PackagesResultPanel({ result }: { result: PackagesBackfillResult }) {
  const t = useTranslations("settings");
  return (
    <div className="space-y-3 rounded-md border p-3">
      <p className="text-sm">{result.message}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <ResultStat
          label={t("artifactsScanned_hd19")}
          value={String(result.artifacts_scanned)}
        />
        <ResultStat
          label={t("packagesRegistered_lzE1")}
          value={String(result.packages_registered)}
        />
        <ResultStat
          label={t("artifactsSkipped_h3Nj")}
          value={String(result.artifacts_skipped)}
        />
        <ResultStat
          label={t("artifactsFailed_AajM")}
          value={String(result.artifacts_failed)}
        />
      </div>
    </div>
  );
}

export function MaintenanceCard() {
  const t = useTranslations("settings");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [ledgerConfirmOpen, setLedgerConfirmOpen] = useState(false);
  const [packagesConfirmOpen, setPackagesConfirmOpen] = useState(false);
  const [repositoryKey, setRepositoryKey] = useState(ALL_REPOSITORIES);

  const isAdmin = Boolean(user?.is_admin);
  const { data: repositories } = useRepositories(
    { per_page: 1000 },
    { enabled: isAdmin },
  );

  const ledgerMutation = useMutation({
    mutationFn: () => maintenanceApi.backfillStorageLedger(),
    onSuccess: (result) => {
      setLedgerConfirmOpen(false);
      toast.success(
        result.repositories_repaired > 0
          ? `Repaired ${result.repositories_repaired} ledger row(s)`
          : "Storage ledger already consistent",
      );
      // The headline this repairs is /admin/stats.total_storage_bytes, which
      // the dashboard reads from the admin-stats query.
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.ADMIN_STATS });
    },
    onError: mutationErrorToast(t("failedToRecomputeThe_pyik")),
  });

  const packagesMutation = useMutation({
    mutationFn: (key: string | undefined) => maintenanceApi.backfillPackages(key),
    onSuccess: (result) => {
      setPackagesConfirmOpen(false);
      toast.success(
        t("registeredPackageSFrom_hJ0R", { packages_registered: result.packages_registered, artifacts_scanned: result.artifacts_scanned }),
      );
      queryClient.invalidateQueries({ queryKey: ["packages"] });
    },
    onError: mutationErrorToast(t("failedToBackfillThe_q2O1")),
  });

  if (!isAdmin) return null;

  const scopedKey =
    repositoryKey === ALL_REPOSITORIES ? undefined : repositoryKey;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Wrench className="size-4 text-muted-foreground" />
          <CardTitle className="text-base">{t("maintenance_lN4w")}</CardTitle>
        </div>
        <CardDescription>
          {t("oneShotRepairActions_pHwf")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("recomputeStorageLedger_oWHq")}</p>
            <p className="text-xs text-muted-foreground">
              Recomputes each repository&apos;s usage ledger from the artifact,
              proxy-cache, and OCI blob tables. A database restored from backup
              never fires the triggers that maintain the ledger, so the storage
              headline can understate the real figure by orders of magnitude.
              Nothing is deleted — only the accounting is rewritten.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={() => setLedgerConfirmOpen(true)}
            disabled={ledgerMutation.isPending}
          >
            {ledgerMutation.isPending && (
              <Loader2 className="size-4 mr-2 animate-spin" />
            )}
            {ledgerMutation.isPending ? "Recomputing..." : "Recompute Ledger"}
          </Button>
          {ledgerMutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {toUserMessage(
                  ledgerMutation.error,
                  t("failedToRecomputeThe_pyik"),
                )}
              </AlertDescription>
            </Alert>
          )}
          {ledgerMutation.data && (
            <LedgerResultPanel result={ledgerMutation.data} />
          )}
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">{t("backfillPackageCatalog_8Xlr")}</p>
            <p className="text-xs text-muted-foreground">
              {t("replaysExistingArtifactsThroug_pZe8")}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="packages-backfill-repository" className="text-sm">
              {t("repository_MSOG")}
            </Label>
            <Select value={repositoryKey} onValueChange={setRepositoryKey}>
              <SelectTrigger
                id="packages-backfill-repository"
                className="w-full sm:w-80"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_REPOSITORIES}>
                  {t("allRepositories_xx04")}
                </SelectItem>
                {(repositories?.items ?? []).map((repo) => (
                  <SelectItem key={repo.id} value={repo.key}>
                    {repo.key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            variant="outline"
            onClick={() => setPackagesConfirmOpen(true)}
            disabled={packagesMutation.isPending}
          >
            {packagesMutation.isPending && (
              <Loader2 className="size-4 mr-2 animate-spin" />
            )}
            {packagesMutation.isPending
              ? "Backfilling..."
              : "Backfill Packages"}
          </Button>
          {packagesMutation.isError && (
            <Alert variant="destructive">
              <AlertDescription>
                {toUserMessage(
                  packagesMutation.error,
                  t("failedToBackfillThe_q2O1"),
                )}
              </AlertDescription>
            </Alert>
          )}
          {packagesMutation.data && (
            <PackagesResultPanel result={packagesMutation.data} />
          )}
        </div>
      </CardContent>

      <ConfirmDialog
        open={ledgerConfirmOpen}
        onOpenChange={setLedgerConfirmOpen}
        title={t("recomputeStorageLedger_FvFx")}
        description={t("everyRepositorySUsage_80Ca")}
        confirmText={t("recompute_1xCV")}
        loading={ledgerMutation.isPending}
        onConfirm={() => ledgerMutation.mutate()}
      />

      <ConfirmDialog
        open={packagesConfirmOpen}
        onOpenChange={setPackagesConfirmOpen}
        title={t("backfillPackageCatalog_uzOP")}
        description={
          scopedKey
            ? `Existing artifacts in "${scopedKey}" are replayed through the package-catalog upsert. Nothing is deleted and the action is idempotent.`
            : "Existing artifacts in every catalog-eligible hosted repository are replayed through the package-catalog upsert. Nothing is deleted and the action is idempotent, but a full walk may take a while on a large instance."
        }
        confirmText={t("backfill_o7ta")}
        loading={packagesMutation.isPending}
        onConfirm={() => packagesMutation.mutate(scopedKey)}
      />
    </Card>
  );
}
