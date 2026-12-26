"use client";

import { useTranslations } from "next-intl";

import React, { useState, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { securityApi } from "@/lib/api/security";
import { useRepositories } from "@/hooks/use-repositories";
import { mutationErrorToast } from "@/lib/error-utils";
import type {
  ScanPolicy,
  CreatePolicyRequest,
  UpdatePolicyRequest,
} from "@/types/security";
import type { Repository } from "@/types";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

import { PageHeader } from "@/components/common/page-header";
import { countPredicates, isInert } from "@/lib/policy-predicates";
import {
  PredicateFields,
  draftFromPredicates,
  predicatesFromDraft,
  type PredicateDraft,
} from "./_components/predicate-fields";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";

// -- severity colors --

const SEVERITY_BADGE: Record<string, string> = {
  critical:
    "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-800",
  high: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 border-orange-200 dark:border-orange-800",
  medium:
    "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border-amber-200 dark:border-amber-800",
  low: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-blue-200 dark:border-blue-800",
};

const SEVERITY_OPTIONS = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

// -- form state types --

interface PolicyFormState {
  name: string;
  max_severity: string;
  block_unscanned: boolean;
  block_on_fail: boolean;
  is_enabled: boolean;
  repository_id: string;
  predicates: PredicateDraft;
  /**
   * Whether the backend reported a predicate document for this policy. On
   * edit, a backend that predates predicates (#4058) gets no document.
   */
  predicatesSupported: boolean;
}

const DEFAULT_FORM: PolicyFormState = {
  name: "",
  max_severity: "high",
  block_unscanned: false,
  block_on_fail: false,
  is_enabled: true,
  repository_id: "",
  predicates: draftFromPredicates(undefined),
  predicatesSupported: true,
};

// Radix Select can't hold an empty-string value, so a global (unscoped) policy
// is represented by this sentinel in the picker and mapped back to "" on change.
const GLOBAL_VALUE = "__global__";

// Most repos are created with name == key; only show the "(key)" suffix when it
// adds information, so the common case reads "anti-abuse-builds", not
// "anti-abuse-builds (anti-abuse-builds)".
function repoLabel(repo: { name: string; key: string }): string {
  return repo.name === repo.key ? repo.key : `${repo.name} (${repo.key})`;
}

// -- shared form fields (extracted to avoid react-hooks/static-components) --

function PolicyFormFields({
  form,
  setForm,
  showEnabled,
  showRepoId,
  repos,
  reposLoading,
}: {
  form: PolicyFormState;
  setForm: React.Dispatch<React.SetStateAction<PolicyFormState>>;
  showEnabled?: boolean;
  showRepoId?: boolean;
  repos?: Repository[];
  reposLoading?: boolean;
}) {
  const t = useTranslations("security");
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="policy-name">{t("policyName_crq0")}</Label>
        <Input
          id="policy-name"
          placeholder={t("eGBlockCritical_LGyM")}
          value={form.name}
          onChange={(e) =>
            setForm((f) => ({ ...f, name: e.target.value }))
          }
          required
        />
      </div>
      <div className="space-y-2">
        <Label>{t("maxSeverityThreshold_nNYB")}</Label>
        <Select
          value={form.max_severity}
          onValueChange={(v) =>
            setForm((f) => ({ ...f, max_severity: v }))
          }
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SEVERITY_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {t("blockArtifactsWithFindings_x3GO")}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Switch
          id="block-unscanned"
          checked={form.block_unscanned}
          onCheckedChange={(v) =>
            setForm((f) => ({ ...f, block_unscanned: v }))
          }
        />
        <Label htmlFor="block-unscanned" className="text-sm">
          {t("blockUnscannedArtifacts_G4xk")}
        </Label>
      </div>
      <div className="flex items-center gap-3">
        <Switch
          id="block-on-fail"
          checked={form.block_on_fail}
          onCheckedChange={(v) =>
            setForm((f) => ({ ...f, block_on_fail: v }))
          }
        />
        <Label htmlFor="block-on-fail" className="text-sm">
          {t("blockOnScanFailure_HPBE")}
        </Label>
      </div>
      {showEnabled && (
        <div className="flex items-center gap-3">
          <Switch
            id="policy-enabled"
            checked={form.is_enabled}
            onCheckedChange={(v) =>
              setForm((f) => ({ ...f, is_enabled: v }))
            }
          />
          <Label htmlFor="policy-enabled" className="text-sm">
            {t("policyEnabled_SP8u")}
          </Label>
        </div>
      )}
      {form.predicatesSupported ? (
        <PredicateFields
          draft={form.predicates}
          onChange={(predicates) => setForm((f) => ({ ...f, predicates }))}
        />
      ) : (
        <p className="text-xs text-muted-foreground">
          {t("thisBackendDoesNot_5J9j")}
        </p>
      )}
      {showRepoId && (
        <div className="space-y-2">
          <Label htmlFor="policy-repo-id">{t("repositoryOptional_8LUt")}</Label>
          <Select
            value={form.repository_id || GLOBAL_VALUE}
            onValueChange={(v) =>
              setForm((f) => ({
                ...f,
                repository_id: v === GLOBAL_VALUE ? "" : v,
              }))
            }
            disabled={reposLoading}
          >
            <SelectTrigger id="policy-repo-id" className="w-full">
              <SelectValue placeholder={reposLoading ? "Loading..." : "Select a repository"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={GLOBAL_VALUE}>{t("globalAllRepositories_fkZk")}</SelectItem>
              {(repos ?? []).map((repo) => (
                <SelectItem key={repo.id} value={repo.id}>
                  {repoLabel(repo)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t("scopeThisPolicyTo_gAXA")}
          </p>
        </div>
      )}
    </div>
  );
}

export default function SecurityPoliciesPage() {
  const t = useTranslations("security");
  const queryClient = useQueryClient();

  // -- modal state --
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedPolicy, setSelectedPolicy] = useState<ScanPolicy | null>(
    null
  );

  const [createForm, setCreateForm] = useState<PolicyFormState>({
    ...DEFAULT_FORM,
  });
  const [editForm, setEditForm] = useState<PolicyFormState>({
    ...DEFAULT_FORM,
  });

  // -- queries --
  const { data: policies, isLoading } = useQuery({
    queryKey: ["security", "policies"],
    queryFn: securityApi.listPolicies,
  });

  // Repositories for the scope picker and to resolve a policy's repository_id
  // (a UUID) to a human name+key in the list. Same call the release-target
  // picker uses.
  const { data: repoList, isLoading: reposLoading } = useRepositories({ per_page: 200 });
  const repoById = useMemo(() => {
    const map = new Map<string, Repository>();
    for (const repo of repoList?.items ?? []) map.set(repo.id, repo);
    return map;
  }, [repoList]);

  // -- mutations --
  const createMutation = useMutation({
    mutationFn: (req: CreatePolicyRequest) => securityApi.createPolicy(req),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security", "policies"] });
      setCreateOpen(false);
      setCreateForm({ ...DEFAULT_FORM });
      toast.success(t("policyCreated_DfR2"));
    },
    onError: mutationErrorToast(t("failedToCreatePolicy_jo0g")),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, req }: { id: string; req: UpdatePolicyRequest }) =>
      securityApi.updatePolicy(id, req),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security", "policies"] });
      setEditOpen(false);
      setSelectedPolicy(null);
      toast.success(t("policyUpdated_RGsU"));
    },
    onError: mutationErrorToast(t("failedToUpdatePolicy_NwZ9")),
  });

  const deleteMutation = useMutation({
    mutationFn: securityApi.deletePolicy,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["security", "policies"] });
      setDeleteOpen(false);
      setSelectedPolicy(null);
      toast.success(t("policyDeleted_jcPT"));
    },
    onError: mutationErrorToast(t("failedToDeletePolicy_FdsQ")),
  });

  const handleEdit = useCallback((policy: ScanPolicy) => {
    setSelectedPolicy(policy);
    setEditForm({
      name: policy.name,
      max_severity: policy.max_severity,
      block_unscanned: policy.block_unscanned,
      block_on_fail: policy.block_on_fail,
      is_enabled: policy.is_enabled,
      repository_id: policy.repository_id ?? "",
      predicates: draftFromPredicates(policy.predicates),
      predicatesSupported: policy.predicates !== undefined,
    });
    setEditOpen(true);
  }, []);

  const handleDelete = useCallback((policy: ScanPolicy) => {
    setSelectedPolicy(policy);
    setDeleteOpen(true);
  }, []);

  // -- table columns --
  const columns: DataTableColumn<ScanPolicy>[] = [
    {
      id: "name",
      header: t("name_cJoj"),
      accessor: (r) => r.name,
      sortable: true,
      cell: (r) => (
        <span className="flex items-center gap-2">
          <span className="text-sm font-medium">{r.name}</span>
          {r.predicates && !isInert(r.predicates) && (
            <Badge variant="outline" className="text-[11px] font-normal">
              {countPredicates(r.predicates)} {t("predicate_BERD")}
              {countPredicates(r.predicates) === 1 ? "" : "s"}
            </Badge>
          )}
        </span>
      ),
    },
    {
      id: "scope",
      header: t("scope_RlGj"),
      accessor: (r) => (r.repository_id ? "repo" : "global"),
      cell: (r) =>
        r.repository_id ? (
          <Badge variant="secondary" className="text-xs font-normal">
            {repoById.get(r.repository_id)
              ? repoLabel(repoById.get(r.repository_id)!)
              : `Repo: ${r.repository_id.slice(0, 8)}...`}
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border-blue-200 dark:border-blue-800 text-xs font-medium"
          >
            {t("global_XxGE")}
          </Badge>
        ),
    },
    {
      id: "max_severity",
      header: t("severityThreshold_TjnE"),
      accessor: (r) => r.max_severity,
      cell: (r) => (
        <Badge
          variant="outline"
          className={`border font-semibold uppercase text-xs ${SEVERITY_BADGE[r.max_severity] ?? ""}`}
        >
          {r.max_severity}
        </Badge>
      ),
    },
    {
      id: "block_unscanned",
      header: t("blockUnscanned_FiGo"),
      cell: (r) =>
        r.block_unscanned ? (
          <Badge
            variant="outline"
            className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-800 text-xs font-medium"
          >
            {t("yes_U5fg")}
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">{t("no_gWxS")}</span>
        ),
    },
    {
      id: "block_on_fail",
      header: t("blockOnFail_uIo5"),
      cell: (r) =>
        r.block_on_fail ? (
          <Badge
            variant="outline"
            className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 border-red-200 dark:border-red-800 text-xs font-medium"
          >
            {t("yes_U5fg")}
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">{t("no_gWxS")}</span>
        ),
    },
    {
      id: "enabled",
      header: t("enabled_3xdK"),
      accessor: (r) => (r.is_enabled ? "yes" : "no"),
      cell: (r) =>
        r.is_enabled ? (
          <Badge
            variant="outline"
            className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800 text-xs font-medium"
          >
            {t("active_pzO4")}
          </Badge>
        ) : (
          <Badge variant="secondary" className="text-xs font-normal">
            {t("disabled_9PRH")}
          </Badge>
        ),
    },
    {
      id: "created_at",
      header: t("created_rM9A"),
      accessor: (r) => r.created_at,
      sortable: true,
      cell: (r) => (
        <span className="text-sm text-muted-foreground">
          {new Date(r.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: (r) => (
        <div
          className="flex items-center gap-1 justify-end"
          onClick={(e) => e.stopPropagation()}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={t("edit_Pfrh", { name: r.name })}
                onClick={() => handleEdit(r)}
              >
                <Pencil className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("edit_UwFk")}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-destructive hover:text-destructive"
                onClick={() => handleDelete(r)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("delete_9v2S")}</TooltipContent>
          </Tooltip>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("securityPolicies_e876")}
        description={t("defineEnforcementRulesThat_S5aT")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            {t("createPolicy_B7Sz")}
          </Button>
        }
      />

      {/* Data table */}
      <DataTable
        columns={columns}
        data={policies ?? []}
        loading={isLoading}
        emptyMessage={t("noSecurityPoliciesDefined_CvTg")}
        rowKey={(r) => r.id}
      />

      {/* Create Policy Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) setCreateForm({ ...DEFAULT_FORM });
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("createSecurityPolicy_nTiD")}</DialogTitle>
            <DialogDescription>
              {t("defineANewPolicy_Ph21")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate({
                name: createForm.name,
                max_severity: createForm.max_severity,
                block_unscanned: createForm.block_unscanned,
                block_on_fail: createForm.block_on_fail,
                repository_id: createForm.repository_id || null,
                // An empty document is the same as none; only send real ones.
                ...(isInert(predicatesFromDraft(createForm.predicates))
                  ? {}
                  : { predicates: predicatesFromDraft(createForm.predicates) }),
              });
            }}
          >
            <PolicyFormFields
              form={createForm}
              setForm={setCreateForm}
              showRepoId
              repos={repoList?.items ?? []}
              reposLoading={reposLoading}
            />
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setCreateForm({ ...DEFAULT_FORM });
                }}
              >
                {t("cancel_d9SE")}
              </Button>
              <Button
                type="submit"
                disabled={
                  !createForm.name.trim() || createMutation.isPending
                }
              >
                {createMutation.isPending ? "Creating..." : "Create Policy"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Policy Dialog */}
      <Dialog
        open={editOpen}
        onOpenChange={(o) => {
          setEditOpen(o);
          if (!o) setSelectedPolicy(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("editPolicy_kIE8")}</DialogTitle>
            <DialogDescription>
              {t("updateTheEnforcementRules_xoG5")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (selectedPolicy) {
                updateMutation.mutate({
                  id: selectedPolicy.id,
                  req: {
                    name: editForm.name,
                    max_severity: editForm.max_severity,
                    block_unscanned: editForm.block_unscanned,
                    block_on_fail: editForm.block_on_fail,
                    is_enabled: editForm.is_enabled,
                    // The backend replaces the stored document wholesale, so
                    // send the full edited document (clearing works too).
                    ...(editForm.predicatesSupported
                      ? { predicates: predicatesFromDraft(editForm.predicates) }
                      : {}),
                  },
                });
              }
            }}
          >
            <PolicyFormFields
              form={editForm}
              setForm={setEditForm}
              showEnabled
            />
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setEditOpen(false);
                  setSelectedPolicy(null);
                }}
              >
                {t("cancel_d9SE")}
              </Button>
              <Button
                type="submit"
                disabled={
                  !editForm.name.trim() || updateMutation.isPending
                }
              >
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(o) => {
          setDeleteOpen(o);
          if (!o) setSelectedPolicy(null);
        }}
        title={t("deletePolicy_TZMH")}
        description={`Are you sure you want to delete the policy "${selectedPolicy?.name}"? This action cannot be undone.`}
        confirmText={t("deletePolicy_TZMH")}
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (selectedPolicy) {
            deleteMutation.mutate(selectedPolicy.id);
          }
        }}
      />
    </div>
  );
}
