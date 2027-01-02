"use client";

import { useTranslations } from "next-intl";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, ChevronUp, ChevronDown, ShieldCheck } from "lucide-react";

import { repositoriesApi } from "@/lib/api/repositories";
import { useAuth } from "@/providers/auth-provider";
import { mutationErrorToast } from "@/lib/error-utils";
import type { Repository, VirtualRepoMember } from "@/types";
import { REPO_TYPE_COLORS } from "@/lib/utils";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { ListError } from "@/components/common/list-error";
import { RepositoryPicker } from "@/components/common/repository-picker";

interface VirtualMembersPanelProps {
  repository: Repository;
}

/**
 * Member type as a reader of a channel thinks of it: a `local` repository is
 * where packages are published, so it is "hosted"; the rest keep their names.
 */
export function memberTypeLabel(repoType: string): string {
  return repoType === "local" ? "hosted" : repoType;
}

export function VirtualMembersPanel({ repository }: VirtualMembersPanelProps) {
  const t = useTranslations("repositories");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // Conda virtual channels exclude remote versions of a name any hosted member
  // publishes (backend 1.11.0, dependency-confusion guard); say so where the
  // member order is managed, because priority alone does not explain it.
  const isConda =
    repository.format === "conda" || repository.format === "conda_native";
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<VirtualRepoMember | null>(null);

  // Fetch members for this virtual repo
  const { data: membersData, isLoading: membersLoading, error: membersError, refetch: refetchMembers } = useQuery({
    queryKey: ["virtual-members", repository.key],
    queryFn: () => repositoriesApi.listMembers(repository.key),
    enabled: repository.repo_type === "virtual",
  });

  const members = useMemo(() => membersData?.members ?? [], [membersData?.members]);
  const sortedMembers = useMemo(
    () => [...members].sort((a, b) => a.priority - b.priority),
    [members]
  );

  // Mutations
  const addMemberMutation = useMutation({
    mutationFn: (memberKey: string) =>
      repositoriesApi.addMember(repository.key, memberKey),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["virtual-members", repository.key] });
      queryClient.invalidateQueries({ queryKey: ["repository", repository.key] });
      toast.success(t("memberAdded_7YYS"));
    },
    onError: mutationErrorToast(t("failedToAddMember_cWiZ")),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (memberKey: string) =>
      repositoriesApi.removeMember(repository.key, memberKey),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["virtual-members", repository.key] });
      queryClient.invalidateQueries({ queryKey: ["repository", repository.key] });
      setRemoveDialogOpen(false);
      setMemberToRemove(null);
      toast.success(t("memberRemoved_FmaX"));
    },
    onError: mutationErrorToast(t("failedToRemoveMember_0C33")),
  });

  const reorderMutation = useMutation({
    mutationFn: (newOrder: { member_key: string; priority: number }[]) =>
      repositoriesApi.reorderMembers(repository.key, newOrder),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["virtual-members", repository.key] });
      queryClient.invalidateQueries({ queryKey: ["repository", repository.key] });
    },
    onError: mutationErrorToast(t("failedToReorderMembers_CbhC")),
  });

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const newOrder = [...sortedMembers];
    [newOrder[index - 1], newOrder[index]] = [newOrder[index], newOrder[index - 1]];
    reorderMutation.mutate(
      newOrder.map((m, i) => ({ member_key: m.member_repo_key, priority: i + 1 }))
    );
  };

  const handleMoveDown = (index: number) => {
    if (index === sortedMembers.length - 1) return;
    const newOrder = [...sortedMembers];
    [newOrder[index], newOrder[index + 1]] = [newOrder[index + 1], newOrder[index]];
    reorderMutation.mutate(
      newOrder.map((m, i) => ({ member_key: m.member_repo_key, priority: i + 1 }))
    );
  };

  const handleRemoveClick = (member: VirtualRepoMember) => {
    setMemberToRemove(member);
    setRemoveDialogOpen(true);
  };

  const handleAddMember = (memberKey: string) => {
    addMemberMutation.mutate(memberKey);
    setAddDialogOpen(false);
  };

  if (membersLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium">{t("memberRepositories_XtZO")}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("membersAreResolvedIn_ozhE")}
          </p>
          {!user?.is_admin && (
            <p className="text-xs text-muted-foreground mt-0.5">
              Adding, removing and reordering members needs the admin permission on {repository.key}.
            </p>
          )}
        </div>
        <Button size="sm" onClick={() => setAddDialogOpen(true)}>
          <Plus className="size-4" />
          {t("addMember_T5Ac")}
        </Button>
      </div>

      {isConda && (
        <div
          className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground"
          data-testid="conda-name-ownership-note"
        >
          <ShieldCheck className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p>
            <span className="font-medium text-foreground">
              {t("hostedMembersOwnTheir_ddGX")}
            </span>{" "}
            When a hosted member publishes a package name, versions of that
            name from remote members are left out of this channel&apos;s
            repodata, so a public package cannot shadow an internal one. This
            holds even when the channel&apos;s allowlist leaves the hosted
            package out. Other names are merged in priority order. (Backend
            1.11.0 and later.)
          </p>
        </div>
      )}

      {membersError && !membersData ? (
        <ListError
          className="rounded-lg border"
          error={membersError}
          onRetry={refetchMembers}
        />
      ) : sortedMembers.length === 0 ? (
        <div className="border rounded-lg p-6 text-center text-muted-foreground">
          {membersData?.notice ? (
            <p className="text-sm">{membersData.notice}</p>
          ) : (
            <>
              <p className="text-sm">No member repositories configured.</p>
              <p className="text-xs mt-1">
                Add local or remote repositories to aggregate their artifacts.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="border rounded-lg divide-y">
          {sortedMembers.map((member, index) => (
            <div
              key={member.id}
              className="flex items-center gap-3 p-3 hover:bg-muted/50"
            >
              <div className="flex flex-col gap-0.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => handleMoveUp(index)}
                      disabled={index === 0 || reorderMutation.isPending}
                    >
                      <ChevronUp className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("moveUpHigherPriority_NzO6")}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => handleMoveDown(index)}
                      disabled={index === sortedMembers.length - 1 || reorderMutation.isPending}
                    >
                      <ChevronDown className="size-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("moveDownLowerPriority_0J0N")}</TooltipContent>
                </Tooltip>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm truncate">
                    {member.member_repo_key}
                  </span>
                  <Badge variant="outline" className="text-xs shrink-0">
                    {t("priority_2t18", { priority: member.priority })}
                  </Badge>
                  {member.member_repo_type && (
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        REPO_TYPE_COLORS[member.member_repo_type] ??
                        "bg-muted text-muted-foreground"
                      }`}
                    >
                      {memberTypeLabel(member.member_repo_type)}
                    </span>
                  )}
                </div>
                {member.member_repo_name &&
                  member.member_repo_name !== member.member_repo_key && (
                    <p className="text-xs text-muted-foreground truncate">
                      {member.member_repo_name}
                    </p>
                  )}
              </div>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="text-destructive hover:text-destructive"
                    onClick={() => handleRemoveClick(member)}
                    disabled={removeMemberMutation.isPending}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("removeMember_HDHR")}</TooltipContent>
              </Tooltip>
            </div>
          ))}
        </div>
      )}

      {/* Add Member Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("addMemberRepository_pwFn")}</DialogTitle>
            <DialogDescription>
              Select a {repository.format.toUpperCase()} {t("repositoryToAddAs_zyd7")}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <RepositoryPicker
              aria-label="Repository to add"
              value=""
              scopes={[
                { format: repository.format, repo_type: "local" },
                { format: repository.format, repo_type: "remote" },
              ]}
              filter={(r) => !members.some((m) => m.member_repo_key === r.key)}
              getLabel={(r) => `${r.name === r.key ? r.key : `${r.name} (${r.key})`}, ${r.repo_type}`}
              emptyMessage="No eligible repositories available."
              disabled={addMemberMutation.isPending}
              onSelect={(r) => r && handleAddMember(r.key)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
              {t("cancel_d9SE")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Confirmation Dialog */}
      <ConfirmDialog
        open={removeDialogOpen}
        onOpenChange={setRemoveDialogOpen}
        title={t("removeMember_9pY8")}
        description={`Are you sure you want to remove "${memberToRemove?.member_repo_key}" from this virtual repository? Artifacts from this repository will no longer be resolved through the virtual repository.`}
        confirmText={t("remove_6WOQ")}
        danger
        loading={removeMemberMutation.isPending}
        onConfirm={() => {
          if (memberToRemove) {
            removeMemberMutation.mutate(memberToRemove.member_repo_key);
          }
        }}
      />
    </div>
  );
}
