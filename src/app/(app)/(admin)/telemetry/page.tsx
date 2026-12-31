"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Radio,
  Send,
  Trash2,
  Shield,
  AlertTriangle,
  Bug,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import { telemetryApi } from "@/lib/api/telemetry";
import { mutationErrorToast } from "@/lib/error-utils";
import type { CrashReport, TelemetrySettings } from "@/types/telemetry";
import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { EmptyState } from "@/components/common/empty-state";
import { ListTruncationNotice } from "@/components/common/list-truncation-notice";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/common/confirm-dialog";

const SEVERITY_COLORS: Record<string, string> = {
  critical: "text-destructive",
  error: "text-destructive",
  warning: "text-warning",
  info: "text-info",
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 1) return "< 1h ago";
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function TelemetryPage() {
  const t = useTranslations("telemetry");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [detailCrash, setDetailCrash] = useState<CrashReport | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CrashReport | null>(null);

  const { data: settings, isLoading: settingsLoading, error: settingsError, refetch: refetchSettings } = useQuery({
    queryKey: ["telemetry-settings"],
    queryFn: () => telemetryApi.getSettings(),
    enabled: !!user?.is_admin,
  });

  const { data: crashes, isLoading: crashesLoading, error: crashesError, refetch: refetchCrashes } = useQuery({
    queryKey: ["telemetry-crashes"],
    queryFn: () => telemetryApi.listCrashes({ per_page: 100 }),
    enabled: !!user?.is_admin,
  });

  const { data: pending } = useQuery({
    queryKey: ["telemetry-pending"],
    queryFn: () => telemetryApi.listPending(),
    enabled: !!user?.is_admin,
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (s: TelemetrySettings) => telemetryApi.updateSettings(s),
    onSuccess: () => {
      toast.success(t("settingsUpdated_tPcK"));
      queryClient.invalidateQueries({ queryKey: ["telemetry-settings"] });
    },
    onError: mutationErrorToast(t("failedToUpdateSettings_DW7U")),
  });

  const submitMutation = useMutation({
    mutationFn: (ids: string[]) => telemetryApi.submitCrashes(ids),
    onSuccess: (result) => {
      toast.success(t("crashReportSSubmitted_Cuxy", { marked_submitted: result.marked_submitted }));
      queryClient.invalidateQueries({ queryKey: ["telemetry-crashes"] });
      queryClient.invalidateQueries({ queryKey: ["telemetry-pending"] });
    },
    onError: mutationErrorToast(t("failedToSubmitCrash_IWmZ")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => telemetryApi.deleteCrash(id),
    onSuccess: () => {
      toast.success(t("crashReportDeleted_VGzU"));
      queryClient.invalidateQueries({ queryKey: ["telemetry-crashes"] });
      queryClient.invalidateQueries({ queryKey: ["telemetry-pending"] });
      setDeleteTarget(null);
    },
    onError: mutationErrorToast(t("failedToDeleteCrash_2cJt")),
  });

  function handleToggle(field: keyof TelemetrySettings, value: boolean) {
    if (!settings) return;
    updateSettingsMutation.mutate({ ...settings, [field]: value });
  }

  function handleScrubLevel(level: string) {
    if (!settings) return;
    updateSettingsMutation.mutate({ ...settings, scrub_level: level });
  }

  if (!user?.is_admin) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("telemetry_bdTg")} />
        <Alert variant="destructive">
          <AlertTitle>{t("accessDenied_Fke5")}</AlertTitle>
        </Alert>
      </div>
    );
  }

  const pendingCount = pending?.length ?? 0;
  const totalCrashes = crashes?.total ?? 0;
  const crashItems = crashes?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("telemetryCrashReporting_zWza")}
        description={t("optInCrashReporting_qINT")}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ["telemetry-crashes"] });
              queryClient.invalidateQueries({ queryKey: ["telemetry-pending"] });
            }}
          >
            <RefreshCw className="size-4 mr-1.5" />
            {t("refresh_VuO6")}
          </Button>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={Radio}
          label={t("telemetry_bdTg")}
          value={settings?.enabled ? "Enabled" : "Disabled"}
          unavailable={!settings}
          color={settings?.enabled ? "green" : "default"}
        />
        <StatCard
          icon={Bug}
          label={t("totalCrashes_v18z")}
          value={totalCrashes}
          unavailable={!crashes}
          color={totalCrashes > 0 ? "red" : "green"}
        />
        <StatCard
          icon={Send}
          label={t("pendingSubmit_2Svg")}
          value={pendingCount}
          unavailable={!pending}
          color={pendingCount > 0 ? "yellow" : "green"}
        />
        <StatCard
          icon={Shield}
          label={t("scrubLevel_BeFt")}
          value={settings?.scrub_level ?? "..."}
          unavailable={!!settingsError && !settings}
          color="blue"
        />
      </div>

      {/* Settings Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("telemetrySettings_uzVq")}</CardTitle>
          <CardDescription>
            {t("controlWhatDataIs_PFAH")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {settingsLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-8" />
              ))}
            </div>
          ) : settings ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="telemetry-enabled" className="text-sm font-medium">
                    {t("enableTelemetry_WwxJ")}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t("collectAndReportCrash_OeLB")}
                  </p>
                </div>
                <Switch
                  id="telemetry-enabled"
                  checked={settings.enabled}
                  onCheckedChange={(v) => handleToggle("enabled", v)}
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="telemetry-review-before-send" className="text-sm font-medium">
                    {t("reviewBeforeSend_LKs6")}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t("queueReportsForAdmin_bFv1")}
                  </p>
                </div>
                <Switch
                  id="telemetry-review-before-send"
                  checked={settings.review_before_send}
                  onCheckedChange={(v) =>
                    handleToggle("review_before_send", v)
                  }
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="telemetry-include-logs" className="text-sm font-medium">{t("includeLogs_mRVq")}</Label>
                  <p className="text-xs text-muted-foreground">
                    {t("attachRecentLogLines_MMAL")}
                  </p>
                </div>
                <Switch
                  id="telemetry-include-logs"
                  checked={settings.include_logs}
                  onCheckedChange={(v) => handleToggle("include_logs", v)}
                />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-sm font-medium">
                    {t("piiScrubLevel_WFYf")}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t("howAggressivelyToStrip_nrDs")}
                  </p>
                </div>
                <Select
                  value={settings.scrub_level}
                  onValueChange={handleScrubLevel}
                >
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minimal">{t("minimal_pxHM")}</SelectItem>
                    <SelectItem value="standard">{t("standard_Lfpm")}</SelectItem>
                    <SelectItem value="aggressive">{t("aggressive_tG6y")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Pending Submit Banner */}
      {pendingCount > 0 && (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertTitle>
            {t("pendingCrashReport_63Y8", { pendingCount })}{pendingCount > 1 ? "s" : ""}
          </AlertTitle>
          <AlertDescription className="flex items-center justify-between">
            <span>
              {t("reviewAndSubmitThese_u7rz")}
            </span>
            <Button
              size="sm"
              onClick={() =>
                submitMutation.mutate(pending!.map((c) => c.id))
              }
              disabled={submitMutation.isPending}
            >
              {submitMutation.isPending ? (
                <Loader2 className="size-4 mr-1.5 animate-spin" />
              ) : (
                <Send className="size-4 mr-1.5" />
              )}
              {t("submitAll_QtrV")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Crash Reports Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("crashReports_sxx8")}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {crashesLoading ? (
            <div className="space-y-2 px-6">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : !crashItems.length ? (
            <div className="px-6 pb-4">
              <EmptyState
                icon={Bug}
                title="No crash reports"
                error={crashesError}
                onRetry={refetchCrashes}
                description="No crashes have been recorded. That's good news."
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("error_fy9q")}</TableHead>
                  <TableHead>{t("component_ySxS")}</TableHead>
                  <TableHead>{t("severity_3jFP")}</TableHead>
                  <TableHead className="text-right">{t("count_ZuEp")}</TableHead>
                  <TableHead>{t("lastSeen_IMIm")}</TableHead>
                  <TableHead>{t("status_uufV")}</TableHead>
                  <TableHead className="text-right">{t("actions_w81j")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {crashItems.map((crash) => (
                  <TableRow key={crash.id}>
                    <TableCell>
                      <button
                        className="text-left hover:underline"
                        onClick={() => setDetailCrash(crash)}
                      >
                        <div className="font-medium text-sm truncate max-w-[250px]">
                          {crash.error_type}
                        </div>
                        <div className="text-xs text-muted-foreground truncate max-w-[250px]">
                          {crash.error_message}
                        </div>
                      </button>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{crash.component}</Badge>
                    </TableCell>
                    <TableCell>
                      <span
                        className={`font-medium text-sm ${SEVERITY_COLORS[crash.severity] ?? ""}`}
                      >
                        {crash.severity}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {crash.occurrence_count}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {timeAgo(crash.last_seen_at)}
                    </TableCell>
                    <TableCell>
                      {crash.submitted ? (
                        <Badge variant="secondary">{t("submitted_LgA1")}</Badge>
                      ) : (
                        <Badge>{t("pending_lvYI")}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {!crash.submitted && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              submitMutation.mutate([crash.id])
                            }
                            aria-label={t("submitCrashReport_Pamc", { error_type: crash.error_type })}
                          >
                            <Send className="size-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(crash)}
                          aria-label={t("deleteCrashReport_hgWs", { error_type: crash.error_type })}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <ListTruncationNotice
            className="px-6 pb-4"
            shown={crashItems.length}
            total={crashes?.total ?? 0}
          />
        </CardContent>
      </Card>

      {/* Crash Detail Dialog */}
      <Dialog
        open={!!detailCrash}
        onOpenChange={(open) => !open && setDetailCrash(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{detailCrash?.error_type}</DialogTitle>
            <DialogDescription>{detailCrash?.error_message}</DialogDescription>
          </DialogHeader>
          {detailCrash && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-muted-foreground">{t("component_wgZM")}</span>{" "}
                  {detailCrash.component}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("severity_XZLC")}</span>{" "}
                  <span className={SEVERITY_COLORS[detailCrash.severity] ?? ""}>
                    {detailCrash.severity}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">{t("version_n0kS")}</span>{" "}
                  {detailCrash.app_version}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("occurrences_Co6L")}</span>{" "}
                  {detailCrash.occurrence_count}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("firstSeen_9ceu")}</span>{" "}
                  {new Date(detailCrash.first_seen_at).toLocaleString()}
                </div>
                <div>
                  <span className="text-muted-foreground">{t("lastSeen_C6kF")}</span>{" "}
                  {new Date(detailCrash.last_seen_at).toLocaleString()}
                </div>
                {detailCrash.os_info && (
                  <div className="col-span-2">
                    <span className="text-muted-foreground">OS:</span>{" "}
                    {detailCrash.os_info}
                  </div>
                )}
              </div>
              {detailCrash.stack_trace && (
                <div>
                  <Label className="text-xs text-muted-foreground">
                    {t("stackTrace_v9tT")}
                  </Label>
                  <pre className="mt-1 rounded-md bg-muted p-3 text-xs overflow-x-auto max-h-64 overflow-y-auto">
                    {detailCrash.stack_trace}
                  </pre>
                </div>
              )}
              <div>
                <Label className="text-xs text-muted-foreground">
                  {t("signature_LzKH")}
                </Label>
                <code className="block mt-1 text-xs font-mono text-muted-foreground break-all">
                  {detailCrash.error_signature}
                </code>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteCrashReport_GxAi")}
        description={t("thisWillPermanentlyDelete_rjIP")}
        danger
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
