/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useTranslations } from "next-intl";

import { useState, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Trash2,
  RefreshCw,
  Download,
  Play,
  StopCircle,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  Archive,
  HardDrive,
  CalendarDays,
} from "lucide-react";
import { toast } from "sonner";

import "@/lib/sdk-client";
import {
  listBackups,
  createBackup,
  executeBackup,
  cancelBackup,
  restoreBackup,
  deleteBackup,
} from "@artifact-keeper/sdk";
import { useAuth } from "@/providers/auth-provider";
import { mutationErrorToast } from "@/lib/error-utils";
import { formatBytes } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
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
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { EmptyState } from "@/components/common/empty-state";
import { ListTruncationNotice } from "@/components/common/list-truncation-notice";
import { unwrap } from "@/lib/sdk-utils";

// -- types --

interface Backup {
  id: string;
  type: "full" | "incremental" | "metadata";
  status: "pending" | "in_progress" | "completed" | "failed" | "cancelled";
  storage_path?: string;
  size_bytes: number;
  artifact_count: number;
  started_at?: string;
  completed_at?: string;
  error_message?: string;
  created_by?: string;
  created_at: string;
}

interface BackupsResponse {
  items: Backup[];
  total: number;
}

// -- helpers --

function formatDuration(start: string, end?: string): string {
  if (!end) return "In progress...";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

const STATUS_COLORS: Record<string, "green" | "yellow" | "red" | "blue" | "default"> =
  {
    pending: "default",
    in_progress: "blue",
    completed: "green",
    failed: "red",
    cancelled: "yellow",
  };

const STATUS_ICONS: Record<string, React.ReactNode> = {
  pending: <Clock className="size-3.5" />,
  in_progress: <Loader2 className="size-3.5 animate-spin" />,
  completed: <CheckCircle2 className="size-3.5 text-emerald-600" />,
  failed: <XCircle className="size-3.5 text-red-600" />,
  cancelled: <StopCircle className="size-3.5 text-amber-600" />,
};

const TYPE_COLORS: Record<string, string> = {
  full: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  incremental:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  metadata:
    "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
};

// -- page --

export default function BackupsPage() {
  const t = useTranslations("backups");
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedBackup, setSelectedBackup] = useState<Backup | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("__all__");
  const [backupType, setBackupType] = useState<string>("full");

  // -- queries --
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["backups", statusFilter],
    queryFn: async () => {
      const data = await unwrap(listBackups({
        query: {
          per_page: 100,
          status: statusFilter !== "__all__" ? statusFilter : undefined,
        },
      }));
      return data as any as BackupsResponse;
    },
    enabled: !!user?.is_admin,
    refetchInterval: 10000,
  });

  const backups = data?.items ?? [];

  // -- computed stats --
  const completedBackups = backups.filter((b) => b.status === "completed").length;
  const inProgressBackups = backups.filter(
    (b) => b.status === "in_progress"
  ).length;
  const totalSize = backups
    .filter((b) => b.status === "completed")
    .reduce((acc, b) => acc + b.size_bytes, 0);
  const lastBackup = backups.find((b) => b.status === "completed");

  // -- mutations --
  const createMutation = useMutation({
    mutationFn: async (type: string) => {
      const data = await unwrap(createBackup({
        body: { type },
      }));
      return data as any as Backup;
    },
    onSuccess: () => {
      toast.success(t("backupCreatedSuccessfully_s50d"));
      queryClient.invalidateQueries({ queryKey: ["backups"] });
      setCreateOpen(false);
      setBackupType("full");
    },
    onError: mutationErrorToast(t("failedToCreateBackup_ZmrE")),
  });

  const executeMutation = useMutation({
    mutationFn: async (id: string) => {
      await unwrap(executeBackup({ path: { id } }));
    },
    onSuccess: () => {
      toast.success(t("backupStarted_LhrR"));
      queryClient.invalidateQueries({ queryKey: ["backups"] });
    },
    onError: mutationErrorToast(t("failedToStartBackup_MwuU")),
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      await unwrap(cancelBackup({ path: { id } }));
    },
    onSuccess: () => {
      toast.success(t("backupCancelled_z0rf"));
      queryClient.invalidateQueries({ queryKey: ["backups"] });
    },
    onError: mutationErrorToast(t("failedToCancelBackup_82YJ")),
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: string) => {
      await unwrap(restoreBackup({
        path: { id },
        body: {} as any,
      }));
    },
    onSuccess: () => {
      toast.success(t("restoreStarted_dPKj"));
      queryClient.invalidateQueries({ queryKey: ["backups"] });
      setRestoreOpen(false);
      setSelectedBackup(null);
    },
    onError: mutationErrorToast(t("failedToStartRestore_B1e6")),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await unwrap(deleteBackup({ path: { id } }));
    },
    onSuccess: () => {
      toast.success(t("backupDeleted_8ukv"));
      queryClient.invalidateQueries({ queryKey: ["backups"] });
      setDeleteOpen(false);
      setSelectedBackup(null);
    },
    onError: mutationErrorToast(t("failedToDeleteBackup_6rPm")),
  });

  // -- handlers --
  const handleRestore = useCallback((b: Backup) => {
    setSelectedBackup(b);
    setRestoreOpen(true);
  }, []);

  const handleDelete = useCallback((b: Backup) => {
    setSelectedBackup(b);
    setDeleteOpen(true);
  }, []);

  // -- columns --
  const columns: DataTableColumn<Backup>[] = [
    {
      id: "type",
      header: t("type_Pet0"),
      accessor: (b) => b.type,
      cell: (b) => (
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_COLORS[b.type] ?? ""}`}
        >
          {b.type.toUpperCase()}
        </span>
      ),
    },
    {
      id: "status",
      header: t("status_uufV"),
      accessor: (b) => b.status,
      cell: (b) => (
        <div className="flex items-center gap-1.5">
          {STATUS_ICONS[b.status]}
          <StatusBadge
            status={b.status.replace("_", " ")}
            color={STATUS_COLORS[b.status] ?? "default"}
          />
        </div>
      ),
    },
    {
      id: "size",
      header: t("size_txUj"),
      accessor: (b) => b.size_bytes,
      sortable: true,
      cell: (b) => (
        <span className="text-sm text-muted-foreground">
          {formatBytes(b.size_bytes)}
        </span>
      ),
    },
    {
      id: "artifacts",
      header: t("artifacts_pbef"),
      accessor: (b) => b.artifact_count,
      sortable: true,
      cell: (b) => (
        <span className="text-sm text-muted-foreground">
          {b.artifact_count.toLocaleString()}
        </span>
      ),
    },
    {
      id: "duration",
      header: t("duration_E3AA"),
      cell: (b) => (
        <span className="text-sm text-muted-foreground">
          {b.started_at ? formatDuration(b.started_at, b.completed_at) : "\u2014"}
        </span>
      ),
    },
    {
      id: "created_at",
      header: t("created_rM9A"),
      accessor: (b) => b.created_at,
      sortable: true,
      cell: (b) => (
        <span className="text-sm text-muted-foreground">
          {new Date(b.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      id: "error",
      header: t("error_fy9q"),
      cell: (b) =>
        b.error_message ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="text-sm text-destructive truncate max-w-[200px] block">
                {b.error_message}
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-sm">
              {b.error_message}
            </TooltipContent>
          </Tooltip>
        ) : (
          <span className="text-sm text-muted-foreground">{"\u2014"}</span>
        ),
    },
    {
      id: "actions",
      header: "",
      cell: (b) => (
        <div
          className="flex items-center gap-1 justify-end"
          onClick={(e) => e.stopPropagation()}
        >
          {b.status === "pending" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => executeMutation.mutate(b.id)}
                  disabled={executeMutation.isPending}
                >
                  <Play className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("execute_bqNs")}</TooltipContent>
            </Tooltip>
          )}
          {b.status === "in_progress" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => cancelMutation.mutate(b.id)}
                  disabled={cancelMutation.isPending}
                >
                  <StopCircle className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("cancel_d9SE")}</TooltipContent>
            </Tooltip>
          )}
          {b.status === "completed" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => handleRestore(b)}
                >
                  <Download className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("restore_PL5t")}</TooltipContent>
            </Tooltip>
          )}
          {(b.status === "completed" ||
            b.status === "failed" ||
            b.status === "cancelled") && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-destructive hover:text-destructive"
                  onClick={() => handleDelete(b)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("delete_9v2S")}</TooltipContent>
            </Tooltip>
          )}
        </div>
      ),
    },
  ];

  // -- render --
  if (!user?.is_admin) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("backups_UwzC")} />
        <Alert variant="destructive">
          <AlertTitle>{t("accessDenied_Fke5")}</AlertTitle>
          <AlertDescription>
            {t("youMustBeAn_OkPx")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("backups_UwzC")}
        description={t("createManageAndRestore_OFbt")}
        actions={
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() =>
                    queryClient.invalidateQueries({ queryKey: ["backups"] })
                  }
                >
                  <RefreshCw
                    className={`size-4 ${isFetching ? "animate-spin" : ""}`}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("refresh_VuO6")}</TooltipContent>
            </Tooltip>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              {t("createBackup_0GDP")}
            </Button>
          </div>
        }
      />

      {/* In-progress alert */}
      {inProgressBackups > 0 && (
        <Alert>
          <Loader2 className="size-4 animate-spin" />
          <AlertTitle>{t("backupInProgress_k8QJ")}</AlertTitle>
          <AlertDescription>
            {t("backupSCurrentlyRunning_pcLk", { inProgressBackups })}
          </AlertDescription>
        </Alert>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Archive}
          label={t("totalBackups_RYuP")}
          value={backups.length}
          color="blue"
        />
        <StatCard
          icon={CheckCircle2}
          label={t("completed_F5iz")}
          value={completedBackups}
          color="green"
        />
        <StatCard
          icon={HardDrive}
          label={t("totalBackupSize_lGGz")}
          value={formatBytes(totalSize)}
          color="purple"
        />
        <StatCard
          icon={CalendarDays}
          label={t("lastBackup_uGVg")}
          value={
            lastBackup
              ? new Date(lastBackup.created_at).toLocaleDateString()
              : "Never"
          }
          color="default"
        />
      </div>

      {/* Filter */}
      <div className="flex items-center gap-3">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder={t("filterByStatus_9DZT")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">{t("allStatuses_ZAUX")}</SelectItem>
            <SelectItem value="pending">{t("pending_lvYI")}</SelectItem>
            <SelectItem value="in_progress">{t("inProgress_9h6t")}</SelectItem>
            <SelectItem value="completed">{t("completed_F5iz")}</SelectItem>
            <SelectItem value="failed">{t("failed_Cf71")}</SelectItem>
            <SelectItem value="cancelled">{t("cancelled_obS7")}</SelectItem>
          </SelectContent>
        </Select>
        {statusFilter !== "__all__" && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setStatusFilter("__all__")}
          >
            {t("clearFilter_tmfW")}
          </Button>
        )}
      </div>

      {/* Table */}
      {!isLoading && backups.length === 0 ? (
        <EmptyState
          icon={Archive}
          title={t("noBackupsYet_IBTx")}
          description={t("createABackupTo_t9v4")}
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              {t("createBackup_0GDP")}
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={backups}
          loading={isLoading}
          emptyMessage={t("noBackupsFound_N7MB")}
          rowKey={(b) => b.id}
        />
      )}
      <ListTruncationNotice shown={backups.length} total={data?.total ?? 0} />

      {/* Create Backup Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) setBackupType("full");
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("createBackup_0GDP")}</DialogTitle>
            <DialogDescription>
              {t("chooseABackupType_r18g")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate(backupType);
            }}
          >
            <div className="space-y-2">
              <Label>{t("backupType_DuJY")}</Label>
              <Select value={backupType} onValueChange={setBackupType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="full">
                    {t("fullCompleteBackupOf_HEk5")}
                  </SelectItem>
                  <SelectItem value="incremental">
                    {t("incrementalOnlyChangesSince_x5OB")}
                  </SelectItem>
                  <SelectItem value="metadata">
                    {t("metadataDatabaseOnlyNo_4y5R")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setBackupType("full");
                }}
              >
                {t("cancel_d9SE")}
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create Backup"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Restore Confirm */}
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={(o) => {
          setRestoreOpen(o);
          if (!o) setSelectedBackup(null);
        }}
        title={t("restoreFromBackup_Xffw")}
        description={`This will restore all data from the backup created on ${selectedBackup ? new Date(selectedBackup.created_at).toLocaleString() : ""}. This operation may overwrite current data. Are you sure?`}
        confirmText={t("yesRestore_ClLR")}
        danger
        loading={restoreMutation.isPending}
        onConfirm={() => {
          if (selectedBackup) restoreMutation.mutate(selectedBackup.id);
        }}
      />

      {/* Delete Confirm */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(o) => {
          setDeleteOpen(o);
          if (!o) setSelectedBackup(null);
        }}
        title={t("deleteBackup_1HNI")}
        description={t("thisWillPermanentlyDelete_UDWt")}
        confirmText={t("deleteBackup_1HNI")}
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (selectedBackup) deleteMutation.mutate(selectedBackup.id);
        }}
      />
    </div>
  );
}
