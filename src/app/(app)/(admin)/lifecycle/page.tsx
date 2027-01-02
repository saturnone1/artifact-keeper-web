"use client";

import { useTranslations } from "next-intl";

import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Recycle,
  Plus,
  Play,
  Eye,
  Trash2,
  Pencil,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/providers/auth-provider";
import {
  lifecycleApi,
  parseLifecycleConfigError,
  withExclusions,
  type LifecycleConfigError,
} from "@/lib/api/lifecycle";
import { useLifecycleCapabilities } from "@/hooks/use-lifecycle-capabilities";
import { mutationErrorToast, toUserMessage } from "@/lib/error-utils";
import { formatBytes } from "@/lib/utils";
import type {
  LifecyclePolicy,
  CreateLifecyclePolicyRequest,
  UpdateLifecyclePolicyRequest,
  PolicyExclusions,
  PolicyExecutionResult,
} from "@/types/lifecycle";
import {
  POLICY_TYPE_LABELS,
  lifecycleScopeLabel,
  type PolicyType,
} from "@/types/lifecycle";
import { PageHeader } from "@/components/common/page-header";
import { StatCard } from "@/components/common/stat-card";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { ExclusionsEditor } from "./_components/exclusions-editor";
import { PreviewResultAlert, countRemovals } from "./_components/preview-result-alert";
import { buildPolicyUpdate, splitPolicyConfig } from "./_components/policy-edit";
import { LifecycleCapabilityNotice } from "@/components/common/lifecycle-capability-notice";
import { Checkbox } from "@/components/ui/checkbox";

function formatDateTime(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A run answers 200 even if parts of it failed; `errors` then says what. */
function toastRun(message: string, errors: string[]) {
  if (errors.length === 0) {
    toast.success(message);
    return;
  }
  const shown = errors.slice(0, 3).join("; ");
  const more = errors.length > 3 ? `; and ${errors.length - 3} more` : "";
  toast.warning(`${message}, with ${errors.length} error(s)`, { description: shown + more });
}

const POLICY_CONFIG_HINTS: Record<string, string> = {
  max_age_days: '{ "days": 90 }',
  max_versions: '{ "keep": 5 }',
  no_downloads_days: '{ "days": 180 }',
  tag_pattern_keep: '{ "pattern": "^release-" }',
  tag_pattern_delete: '{ "pattern": "^snapshot-" }',
  size_quota_bytes: '{ "quota_bytes": 10737418240 }',
};

export default function LifecyclePage() {
  const t = useTranslations("lifecycle");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  // The policy being edited; the create dialog doubles as the edit dialog.
  const [editTarget, setEditTarget] = useState<LifecyclePolicy | null>(null);
  const isEdit = editTarget !== null;
  const [previewResult, setPreviewResult] =
    useState<PolicyExecutionResult | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LifecyclePolicy | null>(
    null
  );

  // Form state
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formType, setFormType] = useState<string>("max_age_days");
  const [formConfig, setFormConfig] = useState('{ "days": 90 }');
  const [formExclusions, setFormExclusions] = useState<PolicyExclusions>({
    versions: [],
    version_patterns: [],
  });
  // Typed into an exclusion input but not added with "+" yet.
  const exclusionDrafts = useRef({ versions: "", version_patterns: "" });
  // Field-level rejection of a `config` key, kept beside the toast so the
  // operator can see which control the backend refused.
  const [configError, setConfigError] = useState<LifecycleConfigError | null>(
    null
  );
  const [formAppliesToAll, setFormAppliesToAll] = useState(false);
  const [formCron, setFormCron] = useState("");
  const capabilities = useLifecycleCapabilities(!!user?.is_admin);
  const canAssign = capabilities.data === true && !capabilities.isError;

  const { data: policies, isLoading, error: policiesError, refetch: refetchPolicies } = useQuery({
    queryKey: ["lifecycle-policies"],
    queryFn: () => lifecycleApi.list(),
    enabled: !!user?.is_admin,
  });

  const createMutation = useMutation({
    mutationFn: (req: CreateLifecyclePolicyRequest) => lifecycleApi.create(req),
    onSuccess: () => {
      toast.success(t("policyCreated_yx5g"));
      queryClient.invalidateQueries({ queryKey: ["lifecycle-policies"] });
      setCreateOpen(false);
      resetForm();
    },
    onError: (err) => {
      setConfigError(parseLifecycleConfigError(err));
      mutationErrorToast(t("failedToCreatePolicy_jo0g"))(err);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, req }: { id: string; req: UpdateLifecyclePolicyRequest }) =>
      lifecycleApi.update(id, req),
    onSuccess: () => {
      toast.success(t("policyUpdated_YC09"));
      queryClient.invalidateQueries({ queryKey: ["lifecycle-policies"] });
      setEditTarget(null);
      resetForm();
    },
    onError: (err) => {
      setConfigError(parseLifecycleConfigError(err));
      mutationErrorToast(t("failedToUpdatePolicy_NwZ9"))(err);
    },
  });
  const savePending = createMutation.isPending || updateMutation.isPending;

  const deleteMutation = useMutation({
    mutationFn: (id: string) => lifecycleApi.delete(id),
    onSuccess: () => {
      toast.success(t("policyDeleted_MEdN"));
      queryClient.invalidateQueries({ queryKey: ["lifecycle-policies"] });
      setDeleteTarget(null);
    },
    onError: mutationErrorToast(t("failedToDeletePolicy_FdsQ")),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      lifecycleApi.update(id, { enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lifecycle-policies"] });
    },
    onError: mutationErrorToast(t("failedToUpdatePolicy_NwZ9")),
  });

  const executeMutation = useMutation({
    mutationFn: (id: string) => lifecycleApi.execute(id),
    onSuccess: (result) => {
      toastRun(
        `Removed ${countRemovals(result.artifacts_removed, result.proxy_cache?.entries_removed ?? 0)} (${formatBytes(result.bytes_freed + (result.proxy_cache?.bytes_freed ?? 0))} freed)`,
        result.errors
      );
      queryClient.invalidateQueries({ queryKey: ["lifecycle-policies"] });
    },
    onError: mutationErrorToast(t("executionFailed_zSDZ")),
  });

  const previewMutation = useMutation({
    mutationFn: (id: string) => lifecycleApi.preview(id),
    onSuccess: (result) => setPreviewResult(result),
    onError: mutationErrorToast(t("previewFailed_1J2j")),
  });

  const executeAllMutation = useMutation({
    mutationFn: () => lifecycleApi.executeAll(),
    onSuccess: (results) => {
      const totalRemoved = results.reduce(
        (sum, r) => sum + r.artifacts_removed,
        0
      );
      const totalCached = results.reduce(
        (sum, r) => sum + (r.proxy_cache?.entries_removed ?? 0),
        0
      );
      const totalFreed = results.reduce(
        (sum, r) => sum + r.bytes_freed + (r.proxy_cache?.bytes_freed ?? 0),
        0
      );
      toastRun(
        `Executed ${results.length} policies: ${countRemovals(totalRemoved, totalCached)} removed, ${formatBytes(totalFreed)} freed`,
        results.flatMap((r) => r.errors.map((e) => `${r.policy_name}: ${e}`))
      );
      queryClient.invalidateQueries({ queryKey: ["lifecycle-policies"] });
    },
    onError: mutationErrorToast(t("executeAllFailed_hyQT")),
  });

  function resetForm() {
    setFormName("");
    setFormDescription("");
    setFormType("max_age_days");
    setFormConfig('{ "days": 90 }');
    setFormExclusions({ versions: [], version_patterns: [] });
    exclusionDrafts.current = { versions: "", version_patterns: "" };
    setConfigError(null);
    setFormAppliesToAll(false);
    setFormCron("");
  }

  function handleDialogOpenChange(open: boolean) {
    if (open) return;
    setCreateOpen(false);
    setEditTarget(null);
    resetForm();
  }

  function openEdit(policy: LifecyclePolicy) {
    const { config, exclusions } = splitPolicyConfig(policy.config);
    setFormName(policy.name);
    setFormDescription(policy.description ?? "");
    setFormType(policy.policy_type);
    setFormConfig(JSON.stringify(config, null, 2));
    setFormExclusions(exclusions);
    setConfigError(null);
    setFormAppliesToAll(policy.applies_to_all);
    setFormCron(policy.cron_schedule ?? "");
    setEditTarget(policy);
  }

  /** The exclusions to save: the added ones and what is still being typed. */
  function exclusionsToSave(): PolicyExclusions {
    const withDraft = (list: keyof PolicyExclusions) => {
      const draft = exclusionDrafts.current[list].trim();
      const items = formExclusions[list];
      return draft && !items.includes(draft) ? [...items, draft] : items;
    };
    return {
      versions: withDraft("versions"),
      version_patterns: withDraft("version_patterns"),
    };
  }

  function handleSubmit() {
    if (editTarget) handleUpdate(editTarget);
    else handleCreate();
  }

  function handleUpdate(policy: LifecyclePolicy) {
    let config: Record<string, unknown>;
    try {
      config = JSON.parse(formConfig);
    } catch {
      toast.error(t("invalidJsonInConfig_yJ7D"));
      return;
    }
    if (policy.cron_schedule && !formCron.trim()) {
      // The backend reads a missing or null schedule as "keep", so an
      // emptied field would look saved while the old schedule kept running.
      toast.error(t("aCronScheduleCannot_k4IF"));
      return;
    }
    if (configError) setConfigError(null);
    const req = buildPolicyUpdate(policy, {
      name: formName,
      description: formDescription,
      config: withExclusions(config, exclusionsToSave()),
      cronSchedule: formCron,
      appliesToAll: formAppliesToAll,
    });
    if (Object.keys(req).length === 0) {
      handleDialogOpenChange(false);
      return;
    }
    updateMutation.mutate({ id: policy.id, req });
  }

  function handleCreate() {
    if (!canAssign) {
      toast.error(t("cleanupPolicyAssignmentSupport_t83D"));
      return;
    }
    let config: Record<string, unknown>;
    try {
      config = JSON.parse(formConfig);
    } catch {
      toast.error(t("invalidJsonInConfig_yJ7D"));
      return;
    }
    // Only clear a standing rejection — an unconditional reset would
    // re-render the form on every submit.
    if (configError) setConfigError(null);
    createMutation.mutate({
      name: formName,
      description: formDescription || undefined,
      policy_type: formType,
      config: withExclusions(config, exclusionsToSave()),
      applies_to_all: formAppliesToAll,
      repository_ids: [],
      ...(formCron.trim() ? { cron_schedule: formCron.trim() } : {}),
    });
  }

  function scopeHelp(): string {
    if (editTarget && formAppliesToAll !== editTarget.applies_to_all) {
      if (formAppliesToAll) {
        const count = editTarget.repository_ids.length;
        return count > 0
          ? `Saving makes this policy global and removes its ${count} explicit repository ${count === 1 ? "assignment" : "assignments"}.`
          : "Saving makes this policy global: it applies to every repository, including repositories created later.";
      }
      return "Saving makes this policy unassigned: it stops applying to every repository until attached from a repository's Settings > Cleanup Policies.";
    }
    if (editTarget && !formAppliesToAll && editTarget.repository_ids.length > 0) {
      const count = editTarget.repository_ids.length;
      return `Assigned to ${count} selected ${count === 1 ? "repository" : "repositories"}. Attach or detach repositories from their Settings > Cleanup Policies.`;
    }
    return formAppliesToAll
      ? "Global policy: cleanup applies to every repository, including repositories created later. Individual repositories cannot opt out."
      : editTarget
        ? "Unassigned: no effect until attached from a repository's Settings > Cleanup Policies."
        : "Created unassigned with no effect until attached from a repository's Settings > Cleanup Policies. You can reuse the same policy across selected repositories.";
  }

  const scopeLocked =
    !canAssign || savePending || editTarget?.scope_source === "legacy";

  if (!user?.is_admin) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("lifecyclePolicies_VYMQ")} />
        <Alert variant="destructive">
          <AlertTitle>{t("accessDenied_Fke5")}</AlertTitle>
        </Alert>
      </div>
    );
  }

  const enabledCount = policies?.filter((p) => p.enabled).length ?? 0;
  const lastRunPolicy = policies
    ?.filter((p) => p.last_run_at)
    .sort(
      (a, b) =>
        new Date(b.last_run_at!).getTime() - new Date(a.last_run_at!).getTime()
    )[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("lifecyclePolicies_VYMQ")}
        description={t("manageArtifactRetentionAnd_Ntyr")}
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => executeAllMutation.mutate()}
              disabled={executeAllMutation.isPending || !enabledCount}
            >
              {executeAllMutation.isPending ? (
                <Loader2 className="size-4 mr-1.5 animate-spin" />
              ) : (
                <Play className="size-4 mr-1.5" />
              )}
              {t("executeAll_GaUZ")}
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4 mr-1.5" />
              {t("newPolicy_1dQ1")}
            </Button>
          </div>
        }
      />

      <LifecycleCapabilityNotice
        pending={capabilities.isPending}
        error={capabilities.error}
        onRetry={() => capabilities.refetch()}
      />
      <p className="text-sm text-muted-foreground">
        {t("previewAndExecutionCover_Tu3d")}
      </p>

      {/* Stats */}
      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <StatCard
            icon={Recycle}
            label={t("totalPolicies_FmbU")}
            value={policies?.length ?? 0}
            color="blue"
          />
          <StatCard
            icon={CheckCircle2}
            label={t("enabled_3xdK")}
            value={enabledCount}
            color="green"
          />
          <StatCard
            icon={RefreshCw}
            label={t("lastExecution_vrdE")}
            value={
              lastRunPolicy?.last_run_at
                ? formatDateTime(lastRunPolicy.last_run_at)
                : "Never"
            }
            color="purple"
          />
        </div>
      )}

      {/* Policy Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("policies_jWEY")}</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {isLoading ? (
            <div className="space-y-2 px-6">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : policiesError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("couldNotLoadCleanup_tZIc")}</AlertTitle>
              <AlertDescription>
                {toUserMessage(policiesError, t("failedToLoadCleanup_GZFg"))}
                <Button variant="outline" size="sm" onClick={() => refetchPolicies()}>{t("retry_n1zY")}</Button>
              </AlertDescription>
            </Alert>
          ) : !policies?.length ? (
            <div className="px-6 pb-4">
              <EmptyState
                icon={Recycle}
                title={t("noLifecyclePolicies_Gurz")}
                description={t("createAPolicyTo_7at2")}
                action={
                  <Button size="sm" onClick={() => setCreateOpen(true)}>
                    <Plus className="size-4 mr-1.5" />
                    {t("createPolicy_B7Sz")}
                  </Button>
                }
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("name_cJoj")}</TableHead>
                  <TableHead>{t("type_Pet0")}</TableHead>
                  <TableHead>{t("scope_RlGj")}</TableHead>
                  <TableHead>{t("status_uufV")}</TableHead>
                  <TableHead className="text-right">{t("lastRun_ce2v")}</TableHead>
                  <TableHead className="text-right">{t("removed_ted8")}</TableHead>
                  <TableHead className="text-right">{t("actions_w81j")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {policies.map((policy) => (
                  <TableRow key={policy.id}>
                    <TableCell>
                      <div>
                        <div className="font-medium">{policy.name}</div>
                        {policy.description && (
                          <div className="text-xs text-muted-foreground truncate max-w-[200px]">
                            {policy.description}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {POLICY_TYPE_LABELS[
                          policy.policy_type as PolicyType
                        ] ?? policy.policy_type}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="whitespace-normal">
                        {lifecycleScopeLabel(policy)}
                      </Badge>
                      {policy.scope_source === "legacy" && (
                        <p className="text-xs text-muted-foreground">{t("legacyScopeReadOnly_d8iF")}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        status={policy.enabled ? "enabled" : "disabled"}
                      />
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {policy.last_run_at
                        ? formatDateTime(policy.last_run_at)
                        : "Never"}
                    </TableCell>
                    <TableCell className="text-right">
                      {policy.last_run_items_removed ?? "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            toggleMutation.mutate({
                              id: policy.id,
                              enabled: !policy.enabled,
                            })
                          }
                          aria-label={`${policy.enabled ? "Disable" : "Enable"} policy ${policy.name}`}
                        >
                          {policy.enabled ? (
                            <XCircle className="size-4" />
                          ) : (
                            <CheckCircle2 className="size-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => previewMutation.mutate(policy.id)}
                          disabled={previewMutation.isPending}
                          aria-label={t("previewPolicyDryRun_0kvP", { name: policy.name })}
                        >
                          <Eye className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => executeMutation.mutate(policy.id)}
                          disabled={executeMutation.isPending}
                          aria-label={t("executePolicy_c5kt", { name: policy.name })}
                        >
                          <Play className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(policy)}
                          aria-label={t("editPolicy_CUMO", { name: policy.name })}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(policy)}
                          aria-label={t("deletePolicy_BjVm", { name: policy.name })}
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
        </CardContent>
      </Card>

      {/* Preview Result */}
      {previewResult && <PreviewResultAlert result={previewResult} />}

      {/* Create / Edit Dialog */}
      <Dialog open={createOpen || isEdit} onOpenChange={handleDialogOpenChange}>
        {/* Bounded height + scroll: the form is taller than a short viewport
            once the exclusion lists fill up, and the footer has to stay
            reachable. Same treatment as the other admin create dialogs. */}
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {isEdit ? "Edit Lifecycle Policy" : "Create Lifecycle Policy"}
            </DialogTitle>
            <DialogDescription>
              {isEdit
                ? "Changes apply from the next run. Only the fields you change are saved."
                : "Define a policy to automatically clean up artifacts."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="lifecycle-name">{t("name_cJoj")}</Label>
              <Input
                id="lifecycle-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder={t("eGCleanupOld_Mn18")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lifecycle-description">{t("description_Vfjr")}</Label>
              <Input
                id="lifecycle-description"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder={t("optionalDescription_purP")}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lifecycle-type">{t("policyType_gLiP")}</Label>
              <Select
                value={formType}
                disabled={isEdit}
                onValueChange={(v) => {
                  setFormType(v);
                  setFormConfig(POLICY_CONFIG_HINTS[v] ?? "{}");
                }}
              >
                <SelectTrigger id="lifecycle-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(POLICY_TYPE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                  {/* A stored type the form does not offer (e.g. composite)
                      still needs an item for the locked select to show. */}
                  {isEdit && !(formType in POLICY_TYPE_LABELS) && (
                    <SelectItem value={formType}>{formType}</SelectItem>
                  )}
                </SelectContent>
              </Select>
              {isEdit && (
                <p className="text-sm text-muted-foreground">
                  {t("thePolicyTypeCannot_7Utq")}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <Checkbox
                  id="lifecycle-applies-to-all"
                  checked={formAppliesToAll}
                  onCheckedChange={(checked) => setFormAppliesToAll(checked === true)}
                  aria-describedby="lifecycle-scope-help"
                  disabled={scopeLocked}
                />
                <Label htmlFor="lifecycle-applies-to-all">
                  {t("automaticallyApplyToAll_Y3eh")}
                </Label>
              </div>
              <p id="lifecycle-scope-help" className="text-sm text-muted-foreground">
                {scopeHelp()}
              </p>
              {isEdit && editTarget?.scope_source === "legacy" && (
                <p className="text-sm text-muted-foreground">
                  {t("thisPolicyUsesA_g49W")}
                </p>
              )}
              {!canAssign && (
                <p role="alert" className="text-sm text-destructive">
                  {isEdit
                    ? "Scope changes are blocked until backend assignment support is confirmed."
                    : "Creation is blocked until backend assignment support is confirmed."}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="lifecycle-config">{t("configJson_NVFq")}</Label>
              <Textarea
                id="lifecycle-config"
                value={formConfig}
                onChange={(e) => setFormConfig(e.target.value)}
                className="font-mono text-sm"
                rows={isEdit ? 5 : 3}
                aria-describedby={
                  configError?.field === "config"
                    ? "lifecycle-config-error"
                    : undefined
                }
                aria-invalid={configError?.field === "config" || undefined}
              />
              {configError?.field === "config" && (
                <p
                  id="lifecycle-config-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {configError.message}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="lifecycle-cron">{t("scheduleCronOptional_OM3g")}</Label>
              <Input
                id="lifecycle-cron"
                value={formCron}
                onChange={(e) => setFormCron(e.target.value)}
                placeholder="e.g., 0 3 * * *"
                className="font-mono text-sm"
                aria-describedby="lifecycle-cron-help"
              />
              <p id="lifecycle-cron-help" className="text-sm text-muted-foreground">
                {editTarget?.cron_schedule
                  ? "Leave as is to keep the current schedule. A schedule cannot be removed once set."
                  : "Empty runs the policy on the default 6-hour cadence."}
              </p>
            </div>
            <ExclusionsEditor
              value={formExclusions}
              onChange={setFormExclusions}
              onDraftChange={(list, draft) => {
                exclusionDrafts.current[list] = draft;
              }}
              versionsError={
                configError?.field === "exclude_versions"
                  ? configError.message
                  : null
              }
              patternsError={
                configError?.field === "exclude_version_patterns"
                  ? configError.message
                  : null
              }
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleDialogOpenChange(false)}>
              {t("cancel_d9SE")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={
                !formName.trim() ||
                savePending ||
                (!isEdit && !canAssign)
              }
            >
              {savePending && (
                <Loader2 className="size-4 mr-1.5 animate-spin" />
              )}
              {isEdit ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deletePolicy_TZMH")}
        description={`Delete "${deleteTarget?.name}"? This cannot be undone.`}
        danger
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
