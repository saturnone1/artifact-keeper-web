"use client";

import { ApiError } from "@/lib/api/fetch";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  ClipboardCheck,
  RefreshCw,
  Loader2,
  ShieldAlert,
  Inbox,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { approvalsApi } from "@/lib/api/approvals";
import { artifactsApi } from "@/lib/api/artifacts";
import { mutationErrorToast } from "@/lib/error-utils";
import type { ApprovalRequest } from "@/types/promotion";
import { APPROVAL_STATUS_COLORS } from "@/types/promotion";
import { formatDate } from "@/lib/utils";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { StatCard } from "@/components/common/stat-card";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";

// -- helpers --

/** The server leaves the name out for accounts that were deleted. */
function requester(request: ApprovalRequest): string {
  return request.requested_by_username ?? request.requested_by;
}

/**
 * Name and version of the artifact (#1419). A request only carries its id, so
 * the id stays when the artifact cannot be loaded, as when it was deleted.
 */
function ArtifactLabel({ id }: { id: string }) {
  const { data } = useQuery({
    queryKey: ["artifact", id],
    queryFn: () => artifactsApi.getById(id),
    staleTime: 5 * 60_000,
  });
  if (!data) return <span className="font-mono text-xs">{id}</span>;
  return (
    <span title={data.path}>
      {data.name}
      {data.version && ` ${data.version}`}
    </span>
  );
}

function PolicySummary({ request }: { request: ApprovalRequest }) {
  const t = useTranslations("approvals");
  const result = request.policy_result;
  if (!result) {
    return (
      <span className="text-sm text-muted-foreground">{t("noPolicyData_9XQt")}</span>
    );
  }

  const violationCount = result.violations?.length ?? 0;

  if (result.passed) {
    return (
      <div className="flex items-center gap-1.5">
        <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="text-sm text-emerald-700 dark:text-emerald-400">
          {t("passed_Jx1g")}
        </span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <ShieldAlert className="size-3.5 text-red-600 dark:text-red-400" />
      <span className="text-sm text-red-700 dark:text-red-400">
        {t("violation_kBQA", { violationCount })}{violationCount !== 1 ? "s" : ""}
      </span>
    </div>
  );
}

function ApprovalStatusBadge({ status }: { status: ApprovalRequest["status"] }) {
  const colors = APPROVAL_STATUS_COLORS[status];
  return (
    <Badge
      variant="outline"
      className={`border font-medium capitalize ${colors}`}
    >
      {status}
    </Badge>
  );
}

// -- page --

export default function ApprovalsPage() {
  const t = useTranslations("approvals");
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Tab state
  const [activeTab, setActiveTab] = useState<"pending" | "history">("pending");

  // Pagination
  const [pendingPage, setPendingPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const perPage = 20;

  // History filter
  const [historyStatus, setHistoryStatus] = useState<string>("__all__");

  // Dialog state
  const [actionDialog, setActionDialog] = useState<{
    type: "approve" | "reject";
    request: ApprovalRequest;
  } | null>(null);
  const [actionNotes, setActionNotes] = useState("");

  // -- queries --

  const {
    data: pendingData,
    isLoading: pendingLoading,
    error: pendingError,
    refetch: refetchPending,
  } = useQuery({
    queryKey: ["approvals", "pending", pendingPage],
    queryFn: () =>
      approvalsApi.listPending({
        page: pendingPage,
        per_page: perPage,
      }),
    enabled: !!user?.is_admin,
  });

  const {
    data: historyData,
    isLoading: historyLoading,
    error: historyError,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ["approvals", "history", historyPage, historyStatus],
    queryFn: () =>
      approvalsApi.listHistory({
        page: historyPage,
        per_page: perPage,
        status: historyStatus !== "__all__" ? historyStatus : undefined,
      }),
    enabled: !!user?.is_admin && activeTab === "history",
  });

  // One row each: only the total is read.
  const { data: approvedTotal } = useQuery({
    queryKey: ["approvals", "total", "approved"],
    queryFn: () => approvalsApi.listHistory({ status: "approved", per_page: 1 }),
    select: (data) => data.pagination.total,
    enabled: !!user?.is_admin,
  });
  const { data: rejectedTotal } = useQuery({
    queryKey: ["approvals", "total", "rejected"],
    queryFn: () => approvalsApi.listHistory({ status: "rejected", per_page: 1 }),
    select: (data) => data.pagination.total,
    enabled: !!user?.is_admin,
  });

  const pendingItems = pendingData?.items ?? [];
  const historyItems = historyData?.items ?? [];
  const pendingTotal = pendingData?.pagination?.total ?? 0;
  // Deciding the last requests of a page leaves it empty: go back to the last
  // page that still has some.
  const lastPendingPage = Math.max(1, Math.ceil(pendingTotal / perPage));
  if (pendingData && pendingPage > lastPendingPage) setPendingPage(lastPendingPage);

  // -- mutations --

  function resetActionDialog() {
    setActionDialog(null);
    setActionNotes("");
  }

  const approveMutation = useMutation({
    mutationFn: ({
      id,
      notes,
      expectedChecksum,
    }: {
      id: string;
      notes?: string;
      expectedChecksum?: string | null;
    }) => approvalsApi.approve(id, notes, expectedChecksum),
    onSuccess: () => {
      toast.success(t("approvalRequestApproved_xWHt"));
      queryClient.invalidateQueries({ queryKey: ["approvals"] });
      resetActionDialog();
    },
    onError: (err) => {
      mutationErrorToast(t("failedToApproveRequest_DRk4"))(err);
      // The content or the request changed since it was shown: reload the
      // queue so the next decision is made on what is there now.
      if (err instanceof ApiError && err.status === 409) {
        queryClient.invalidateQueries({ queryKey: ["approvals"] });
        resetActionDialog();
      }
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes?: string }) =>
      approvalsApi.reject(id, notes),
    onSuccess: () => {
      toast.success(t("approvalRequestRejected_HpkB"));
      queryClient.invalidateQueries({ queryKey: ["approvals"] });
      resetActionDialog();
    },
    onError: mutationErrorToast(t("failedToRejectRequest_DOmy")),
  });

  // `null`, not absent: this backend binds approvals to content, and the
  // request predates that, so approving it can only answer 409.
  const approvalUnbound =
    actionDialog?.type === "approve" &&
    actionDialog.request.artifact_checksum_sha256 === null;

  const isActioning = approveMutation.isPending || rejectMutation.isPending;

  // -- handlers --

  function handleAction() {
    if (!actionDialog) return;
    const { type, request } = actionDialog;
    const notes = actionNotes.trim() || undefined;
    if (type === "approve") {
      approveMutation.mutate({
        id: request.id,
        notes,
        expectedChecksum: request.artifact_checksum_sha256,
      });
    } else {
      rejectMutation.mutate({ id: request.id, notes });
    }
  }

  // -- access check --

  if (!user?.is_admin) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("approvalQueue_xFKt")} />
        <Alert variant="destructive">
          <AlertTitle>{t("accessDenied_Fke5")}</AlertTitle>
        </Alert>
      </div>
    );
  }

  // -- shared column definitions --

  const artifactColumn: DataTableColumn<ApprovalRequest> = {
    id: "artifact",
    header: t("artifact_qneL"),
    accessor: (r) => r.artifact_id,
    cell: (r) => (
      <span className="text-sm font-medium truncate max-w-[280px] block">
        <ArtifactLabel id={r.artifact_id} />
      </span>
    ),
  };

  const promotionPathColumn: DataTableColumn<ApprovalRequest> = {
    id: "promotion_path",
    header: t("promotionPath_JRVP"),
    accessor: (r) => r.source_repository,
    cell: (r) => (
      <div className="flex items-center gap-1.5 text-sm">
        <span className="font-medium">{r.source_repository}</span>
        <ArrowRight className="size-3.5 text-muted-foreground shrink-0" />
        <span className="font-medium">{r.target_repository}</span>
      </div>
    ),
  };

  // -- pending table columns --

  const pendingColumns: DataTableColumn<ApprovalRequest>[] = [
    artifactColumn,
    promotionPathColumn,
    {
      id: "requested_by",
      header: "Requested By",
      accessor: requester,
      sortable: true,
      cell: (r) => (
        <span className="text-sm text-muted-foreground">{requester(r)}</span>
      ),
    },
    {
      id: "requested_at",
      header: t("requested_wmv2"),
      accessor: (r) => r.requested_at,
      sortable: true,
      cell: (r) => (
        <span className="text-sm text-muted-foreground">
          {formatDate(r.requested_at)}
        </span>
      ),
    },
    {
      id: "policy",
      header: t("policy_u5zx"),
      cell: (r) => <PolicySummary request={r} />,
    },
    {
      id: "actions",
      header: t("actions_w81j"),
      cell: (r) => (
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            className="text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-800 dark:hover:bg-emerald-950/40"
            onClick={(e) => {
              e.stopPropagation();
              setActionDialog({ type: "approve", request: r });
            }}
          >
            <CheckCircle2 className="size-3.5 mr-1" />
            {t("approve_eyxF")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-red-700 border-red-300 hover:bg-red-50 dark:text-red-400 dark:border-red-800 dark:hover:bg-red-950/40"
            onClick={(e) => {
              e.stopPropagation();
              setActionDialog({ type: "reject", request: r });
            }}
          >
            <XCircle className="size-3.5 mr-1" />
            {t("reject_KwO1")}
          </Button>
        </div>
      ),
    },
  ];

  // -- history table columns --

  const historyColumns: DataTableColumn<ApprovalRequest>[] = [
    artifactColumn,
    promotionPathColumn,
    {
      id: "status",
      header: t("status_uufV"),
      accessor: (r) => r.status,
      sortable: true,
      cell: (r) => <ApprovalStatusBadge status={r.status} />,
    },
    {
      id: "requested_by",
      header: "Requested By",
      accessor: requester,
      sortable: true,
      cell: (r) => (
        <span className="text-sm text-muted-foreground">{requester(r)}</span>
      ),
    },
    {
      id: "reviewed_by",
      header: "Reviewed By",
      accessor: (r) => r.reviewed_by_username ?? r.reviewed_by ?? "",
      sortable: true,
      cell: (r) => (
        <span className="text-sm text-muted-foreground">
          {r.reviewed_by_username ?? r.reviewed_by ?? "-"}
        </span>
      ),
    },
    {
      id: "reviewed_at",
      header: t("reviewed_MeFk"),
      accessor: (r) => r.reviewed_at ?? "",
      sortable: true,
      cell: (r) => (
        <span className="text-sm text-muted-foreground">
          {r.reviewed_at ? formatDate(r.reviewed_at) : "-"}
        </span>
      ),
    },
    {
      id: "review_notes",
      header: t("notes_cEQA"),
      cell: (r) => (
        <span className="text-sm text-muted-foreground truncate max-w-[200px] block">
          {r.review_notes || "-"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("approvalQueue_xFKt")}
        description={t("reviewAndManagePending_LANw")}
        actions={
          <Button
            variant="outline"
            size="icon"
            aria-label={t("refreshApprovals_Pamo")}
            onClick={() =>
              queryClient.invalidateQueries({ queryKey: ["approvals"] })
            }
          >
            <RefreshCw className="size-4" />
          </Button>
        }
      />

      {/* Stats */}
      {pendingLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-lg" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <StatCard
            icon={Clock}
            label={t("pendingRequests_Rdqg")}
            value={pendingTotal}
            unavailable={!pendingData}
            color={pendingTotal > 0 ? "yellow" : "green"}
          />
          <StatCard
            icon={CheckCircle2}
            label={t("approved_Qbge")}
            value={approvedTotal ?? "-"}
            color="green"
          />
          <StatCard
            icon={XCircle}
            label={t("rejected_J63o")}
            value={rejectedTotal ?? "-"}
            color="red"
          />
        </div>
      )}

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "pending" | "history")}
      >
        <TabsList>
          <TabsTrigger value="pending">
            {t("pending_lvYI")}
            {pendingTotal > 0 && (
              <Badge
                variant="secondary"
                className="ml-2 text-xs tabular-nums"
              >
                {pendingTotal}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="history">{t("history_kMzW")}</TabsTrigger>
        </TabsList>

        {/* Pending Tab */}
        <TabsContent value="pending" className="mt-6">
          {pendingLoading ? (
            <DataTable
              columns={pendingColumns}
              data={[]}
              loading
            />
          ) : pendingItems.length === 0 && !pendingError ? (
            <EmptyState
              icon={Inbox}
              title={t("noPendingApprovals_BU1g")}
              description={t("allPromotionRequestsHave_14wx")}
            />
          ) : (
            <DataTable
              columns={pendingColumns}
              data={pendingItems}
              total={pendingData?.pagination?.total}
              page={pendingPage}
              pageSize={perPage}
              onPageChange={setPendingPage}
              rowKey={(r) => r.id}
              emptyMessage="No pending approval requests."
              error={pendingError}
              onRetry={refetchPending}
            />
          )}
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="mt-6 space-y-4">
          <div className="flex items-center gap-3">
            <Label className="text-sm text-muted-foreground">
              {t("filterByStatus_9DZT")}
            </Label>
            <Select
              value={historyStatus}
              onValueChange={(v) => {
                setHistoryStatus(v);
                setHistoryPage(1);
              }}
            >
              <SelectTrigger className="w-[160px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{t("all_anII")}</SelectItem>
                <SelectItem value="approved">{t("approved_Qbge")}</SelectItem>
                <SelectItem value="rejected">{t("rejected_J63o")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {historyLoading ? (
            <DataTable
              columns={historyColumns}
              data={[]}
              loading
            />
          ) : historyItems.length === 0 && !historyError ? (
            <EmptyState
              icon={ClipboardCheck}
              title={t("noApprovalHistory_THFi")}
              description={t("completedApprovalReviewsWill_5pSh")}
            />
          ) : (
            <DataTable
              columns={historyColumns}
              data={historyItems}
              total={historyData?.pagination?.total}
              page={historyPage}
              pageSize={perPage}
              onPageChange={setHistoryPage}
              rowKey={(r) => r.id}
              emptyMessage="No approval history found."
              error={historyError}
              onRetry={refetchHistory}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Approve / Reject Dialog */}
      <Dialog
        open={!!actionDialog}
        onOpenChange={(open) => {
          if (!open) resetActionDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {actionDialog?.type === "approve"
                ? "Approve Promotion"
                : "Reject Promotion"}
            </DialogTitle>
            <DialogDescription>
              {actionDialog?.type === "approve"
                ? "This will approve the artifact promotion from the source to the target repository."
                : "This will reject the artifact promotion request. The artifact will remain in the source repository."}
            </DialogDescription>
          </DialogHeader>

          {actionDialog && (
            <div className="space-y-4">
              <div className="rounded-md border p-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">Artifact</span>
                  <span className="min-w-0 break-all text-right font-medium">
                    <ArtifactLabel id={actionDialog.request.artifact_id} />
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{t("from_P2YF")}</span>
                  <span className="font-medium">
                    {actionDialog.request.source_repository}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{t("to_rnnq")}</span>
                  <span className="font-medium">
                    {actionDialog.request.target_repository}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Requested by</span>
                  <span>{requester(actionDialog.request)}</span>
                </div>
                {actionDialog.request.artifact_checksum_sha256 && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-muted-foreground shrink-0">SHA-256</span>
                    <span className="font-mono text-xs break-all text-right">
                      {actionDialog.request.artifact_checksum_sha256}
                    </span>
                  </div>
                )}
              </div>

              {approvalUnbound && (
                <Alert variant="destructive">
                  <AlertTitle>{t("requestCannotBeApproved_c7Rz")}</AlertTitle>
                  <AlertDescription>{t("requestPredatesContentBinding_p4Vn")}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="action-notes">{t("notesOptional_TVbK")}</Label>
                <Textarea
                  id="action-notes"
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  placeholder={
                    actionDialog.type === "approve"
                      ? "Add any notes about this approval..."
                      : "Provide a reason for rejection..."
                  }
                  rows={3}
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={resetActionDialog}
              disabled={isActioning}
            >
              {t("cancel_d9SE")}
            </Button>
            <Button
              variant={actionDialog?.type === "approve" ? "default" : "destructive"}
              onClick={handleAction}
              disabled={isActioning || approvalUnbound}
            >
              {isActioning && (
                <Loader2 className="size-4 mr-1 animate-spin" />
              )}
              {actionDialog?.type === "approve" ? "Approve" : "Reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
