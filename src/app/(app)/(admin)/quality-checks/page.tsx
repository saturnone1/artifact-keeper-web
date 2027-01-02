"use client";

import { useTranslations } from "next-intl";

import { useDocumentTitle } from "@/hooks/use-document-title";

import { useState } from "react";
import { useQueries, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, PlayCircle, EyeOff, Eye, Loader2, ListChecks } from "lucide-react";
import { toast } from "sonner";

import {
  qualityChecksApi,
  type QualityCheck,
  type QualityIssue,
} from "@/lib/api/quality-checks";
import { artifactsApi } from "@/lib/api/artifacts";
import { mutationErrorToast } from "@/lib/error-utils";
import { useAuth } from "@/providers/auth-provider";
import { useRepositoryLookup } from "@/hooks/use-repositories";
import { DataTablePagination } from "@/components/common/data-table-pagination";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ListError } from "@/components/common/list-error";
import { RepositoryPicker } from "@/components/common/repository-picker";

// A virtual repository has no artifacts of its own to check.
const CHECKABLE = [{ repo_type: "local" }, { repo_type: "remote" }, { repo_type: "staging" }];
const CHECKS_KEY = ["quality-checks"];

function severityVariant(sev: string): "destructive" | "secondary" | "outline" {
  const s = sev.toLowerCase();
  if (s === "critical" || s === "high") return "destructive";
  if (s === "medium") return "secondary";
  return "outline";
}

export default function QualityChecksPage() {
  const tk = useTranslations("qualityChecks");
  useDocumentTitle("Quality Checks");
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [selected, setSelected] = useState<QualityCheck | null>(null);
  const [suppressTarget, setSuppressTarget] = useState<QualityIssue | null>(null);
  const [reason, setReason] = useState("");
  const [runRepoId, setRunRepoId] = useState("");

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { data: checks, isLoading, isError, error, refetch } = useQuery({
    queryKey: [...CHECKS_KEY, page, pageSize],
    queryFn: () => qualityChecksApi.list({ page, per_page: pageSize }),
    enabled: !!user?.is_admin,
  });
  const rows = checks?.items ?? [];
  const repos = useRepositoryLookup(rows.map((c) => c.repository_id));

  // A check carries the ids only, so the paths are read per artifact.
  const artifactIds = [...new Set(rows.map((c) => c.artifact_id))];
  const artifacts = useQueries({
    queries: artifactIds.map((id) => ({
      queryKey: ["quality-check-artifact", id],
      queryFn: () => artifactsApi.getById(id),
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });
  /** "npm-local / cookie/0.4.0/cookie-0.4.0.tgz", with the id for what is unknown. */
  const subject = (c: QualityCheck) => {
    const repo = repos.get(c.repository_id)?.key ?? c.repository_id;
    const path = artifacts[artifactIds.indexOf(c.artifact_id)]?.data?.path ?? c.artifact_id;
    return `${repo} / ${path}`;
  };

  const { data: issues, isLoading: issuesLoading, error: issuesError, refetch: refetchIssues } = useQuery({
    queryKey: ["quality-check-issues", selected?.id],
    queryFn: () => qualityChecksApi.listIssues(selected!.id),
    enabled: !!selected,
  });

  const invalidateIssues = () => {
    queryClient.invalidateQueries({ queryKey: ["quality-check-issues", selected?.id] });
    queryClient.invalidateQueries({ queryKey: CHECKS_KEY });
  };

  const triggerMutation = useMutation({
    mutationFn: (repositoryId: string) => qualityChecksApi.trigger({ repository_id: repositoryId }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: CHECKS_KEY });
      toast.success(res.message || `Queued ${res.queued} artifact(s)`);
    },
    onError: mutationErrorToast(tk("failedToTriggerChecks_zMaG")),
  });

  const suppressMutation = useMutation({
    mutationFn: (vars: { id: string; reason: string }) =>
      qualityChecksApi.suppressIssue(vars.id, vars.reason),
    onSuccess: () => {
      invalidateIssues();
      setSuppressTarget(null);
      setReason("");
      toast.success(tk("issueSuppressed_K52j"));
    },
    onError: mutationErrorToast(tk("failedToSuppressIssue_jf6j")),
  });

  const unsuppressMutation = useMutation({
    mutationFn: (id: string) => qualityChecksApi.unsuppressIssue(id),
    onSuccess: () => {
      invalidateIssues();
      toast.success(tk("issueUnSuppressed_74yU"));
    },
    onError: mutationErrorToast(tk("failedToUnSuppress_4yic")),
  });

  if (!user?.is_admin) {
    return (
      <div className="p-8 text-center text-muted-foreground" role="alert">
        <ShieldCheck className="mx-auto mb-2 size-8 opacity-50" />
        <p className="text-sm">{tk("qualityChecksRequireAdministra_bsYs")}</p>
      </div>
    );
  }

  const canSuppress = reason.trim() !== "" && !suppressMutation.isPending;

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ListChecks className="size-6" />
          <div>
            <h1 className="text-xl font-semibold">{tk("qualityChecks_mUhr")}</h1>
            <p className="text-sm text-muted-foreground">
              {tk("artifactQualityCheckResults_68AK")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <RepositoryPicker
            className="w-56"
            aria-label="Repository to check"
            value={runRepoId}
            scopes={CHECKABLE}
            onSelect={(r) => setRunRepoId(r?.id ?? "")}
          />
          <Button onClick={() => triggerMutation.mutate(runRepoId)} disabled={!runRepoId || triggerMutation.isPending}>
            {triggerMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <PlayCircle className="size-4" />}
            {tk("runChecks_wDgh")}
          </Button>
        </div>
      </div>

      {isLoading && (
        <div className="space-y-2" role="status" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {!isLoading && isError && (
        <ListError
          title="Couldn't load quality checks"
          error={error}
          onRetry={refetch}
          stale={rows.length > 0}
          onPreviousPage={page > 1 ? () => setPage(page - 1) : undefined}
        />
      )}

      {!isLoading && !isError && rows.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-md border border-dashed py-12 text-center text-muted-foreground">
          <ListChecks className="size-8 mb-2 opacity-50" />
          <p className="text-sm">{tk("noQualityCheckResults_5Qvb")}</p>
          <p className="text-xs">{tk("runChecksToEvaluate_QqBX")}</p>
        </div>
      )}

      {!isLoading && rows.length > 0 && (
        <ul className="divide-y rounded-md border">
          {rows.map((c) => {
            const openIssues = c.issues_count - c.suppressed_count;
            return (
            <li key={c.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium capitalize">{c.check_type}</span>
                  {c.passed === true && <Badge variant="secondary">{tk("passed_ap9s")}</Badge>}
                  {c.passed === false && <Badge variant="destructive">{tk("failed_X1HW")}</Badge>}
                  {c.score != null && <span className="text-xs text-muted-foreground">{tk("score_ujFH", { score: c.score })}</span>}
                </div>
                <p className="mt-0.5 break-all font-mono text-xs">{subject(c)}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {tk("issue_XJxf", { issues_count: openIssues })}{openIssues === 1 ? "" : "s"}
                    {c.suppressed_count > 0 &&
                      tk("suppressedCountSuffix", { suppressed_count: c.suppressed_count })}
                  </span>
                  {c.critical_count > 0 && <Badge variant="destructive">{tk("critical_xkqy", { critical_count: c.critical_count })}</Badge>}
                  {c.high_count > 0 && <Badge variant="destructive">{tk("high_Y0xo", { high_count: c.high_count })}</Badge>}
                  {c.medium_count > 0 && <Badge variant="secondary">{tk("medium_kp9A", { medium_count: c.medium_count })}</Badge>}
                  {c.error_message && <span className="truncate max-w-[16rem] text-destructive">· {c.error_message}</span>}
                </p>
              </div>
              <Button variant="ghost" size="sm" aria-label={tk("viewIssuesFor_DxZQ", { check_type: c.check_type, subject: subject(c) })} onClick={() => setSelected(c)} disabled={c.issues_count === 0}>
                {tk("viewIssues_1OBP")}
              </Button>
            </li>
            );
          })}
        </ul>
      )}

      {!isLoading && rows.length > 0 && (
        <DataTablePagination
          total={checks?.total ?? 0}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        />
      )}

      {/* Issues dialog */}
      <Dialog open={selected !== null} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="capitalize">{selected?.check_type} issues</DialogTitle>
            {selected && <p className="break-all font-mono text-xs">{subject(selected)}</p>}
            <DialogDescription>{tk("suppressFindingsThatAre_nnuY")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {issuesLoading && <Skeleton className="h-16 w-full" />}
            {!issuesLoading && issuesError && !issues && (
              <ListError error={issuesError} onRetry={refetchIssues} />
            )}
            {!issuesLoading && (issues?.length ?? 0) === 0 && !(issuesError && !issues) && (
              <p className="py-6 text-center text-sm text-muted-foreground">No issues.</p>
            )}
            {!issuesLoading &&
              (issues ?? []).map((iss) => (
                <div key={iss.id} className={`rounded-md border p-3 ${iss.is_suppressed ? "opacity-60" : ""}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge variant={severityVariant(iss.severity)} className="capitalize">{iss.severity}</Badge>
                        <span className="truncate text-sm font-medium">{iss.title}</span>
                        {iss.is_suppressed && <Badge variant="outline">{tk("suppressed_FCPf")}</Badge>}
                      </div>
                      {iss.description && <p className="mt-1 text-xs text-muted-foreground">{iss.description}</p>}
                      {iss.location && <p className="mt-0.5 font-mono text-xs text-muted-foreground">{iss.location}</p>}
                    </div>
                    {iss.is_suppressed ? (
                      <Button variant="ghost" size="sm" aria-label={tk("unSuppress_2x4w", { title: iss.title })} onClick={() => unsuppressMutation.mutate(iss.id)}>
                        <Eye className="size-4" /> {tk("restore_PL5t")}
                      </Button>
                    ) : (
                      <Button variant="ghost" size="sm" aria-label={tk("suppress_Gnnh", { title: iss.title })} onClick={() => { setSuppressTarget(iss); setReason(""); }}>
                        <EyeOff className="size-4" /> {tk("suppress_2BhV")}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Suppress reason dialog */}
      <Dialog open={suppressTarget !== null} onOpenChange={(o) => { if (!o) { setSuppressTarget(null); setReason(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tk("suppressIssue_DFyF")}</DialogTitle>
            <DialogDescription>{tk("aReasonIsRecorded_jhbc")}</DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Label htmlFor="qc-reason" className="sr-only">{tk("reason_8hnM")}</Label>
            <Input id="qc-reason" aria-label={tk("reason_8hnM")} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tk("acceptedRiskFalsePositive_bmTE")} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setSuppressTarget(null); setReason(""); }}>{tk("cancel_d9SE")}</Button>
            <Button disabled={!canSuppress} onClick={() => suppressTarget && suppressMutation.mutate({ id: suppressTarget.id, reason: reason.trim() })}>
              {suppressMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              {tk("suppress_2BhV")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
