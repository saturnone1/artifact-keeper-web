"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Key, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { profileApi } from "@/lib/api/profile";
import { adminApi } from "@/lib/api/admin";
import { apiErrorMessage } from "@/lib/api/fetch";
import { mutationErrorToast, toUserMessage } from "@/lib/error-utils";
import type {
  AccessToken,
  CreateAccessTokenRequest,
  CreateAccessTokenResponse,
} from "@/lib/api/profile";
import type { RepoSelector } from "@/lib/api/service-accounts";
import { serviceAccountsApi } from "@/lib/api/service-accounts";
import {
  backendAtLeast,
  PERSONAL_TOKEN_PREVIEW_MIN,
  PERSONAL_TOKEN_REPO_SELECTOR_MIN,
} from "@/lib/backend-version";
import { useAuth } from "@/providers/auth-provider";
import { SCOPES } from "@/lib/constants/token";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

import { PageHeader } from "@/components/common/page-header";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { TokenCreatedAlert } from "@/components/common/token-created-alert";
import { TokenCreateForm } from "@/components/common/token-create-form";
import { TokenExpiredBadge } from "@/components/common/token-expired-badge";
import { TokenScopeBadges } from "@/components/common/token-scope-badges";
import { selectorHasFilters } from "@/components/common/repo-selector-form";

/**
 * A refused mint is shown with the backend's own words: since backend 1.10.0
 * an out-of-range `expires_in_days` is a 400 whose message names the range the
 * instance policy permits (artifact-keeper#3460, #854), which is the only text
 * that tells the user what to type instead.
 */
function mintErrorMessage(error: unknown, fallback: string): string {
  return apiErrorMessage(error) ?? toUserMessage(error, fallback);
}

function DateCell({ value }: { value?: string | null }) {
  const t = useTranslations("accessTokens");
  if (!value) return <span className="text-sm text-muted-foreground">{t("never_gMMF")}</span>;
  return (
    <span className="text-sm text-muted-foreground">
      {new Date(value).toLocaleDateString()}
    </span>
  );
}

function TokenPrefix({ prefix }: { prefix: string }) {
  return (
    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
      {prefix}...
    </code>
  );
}

/**
 * Before backend 1.11.0 the personal-token endpoint has no repository
 * selector: it dropped one silently, leaving the token unrestricted, so on
 * those backends the create dialog does not offer it and says so instead
 * (web #902, artifact-keeper#4219). Service Accounts is an admin page, so
 * only admins get a link to it.
 */
function PersonalTokenScopeNote({ isAdmin }: { isAdmin: boolean }) {
  return (
    <p
      data-testid="personal-token-scope-note"
      className="border-t pt-4 text-xs text-muted-foreground"
    >
      Personal tokens can be limited to specific repositories on backend
      1.11.0 and later. A personal token can reach every repository your
      account can. For a repository-scoped token, use a{" "}
      {isAdmin ? (
        <Link href="/service-accounts" className="underline underline-offset-2">
          service account
        </Link>
      ) : (
        "service account"
      )}
      .
    </p>
  );
}

/**
 * The repository restriction of a personal token, drawn like the Service
 * Accounts list draws one. Backend 1.12.x and 1.13.0 do not return it on the
 * list endpoint (artifact-keeper#6943), so an absent restriction there says
 * nothing: printing "All repos" for it was false for every restricted token
 * (web #1278).
 */
export function renderRepoAccess(token: AccessToken) {
  if (token.repo_selector) {
    const parts: string[] = [];
    if (token.repo_selector.match_formats?.length) {
      parts.push(`${token.repo_selector.match_formats.length} format(s)`);
    }
    if (token.repo_selector.match_pattern) {
      parts.push(token.repo_selector.match_pattern);
    }
    const labelCount = Object.keys(token.repo_selector.match_labels ?? {}).length;
    if (labelCount > 0) {
      parts.push(`${labelCount} label(s)`);
    }
    return (
      <Badge variant="secondary" className="text-xs">
        {parts.join(", ") || "Selector"}
      </Badge>
    );
  }
  if (token.repository_ids && token.repository_ids.length > 0) {
    return (
      <Badge variant="secondary" className="text-xs">
        {token.repository_ids.length} repo(s)
      </Badge>
    );
  }
  if (token.repo_access_reported) {
    return <span className="text-xs text-muted-foreground">All repos</span>;
  }
  return (
    <span
      className="text-xs text-muted-foreground"
      data-testid="repo-access-not-reported"
    >
      Not reported by this server version
    </span>
  );
}

const DEFAULT_SCOPES = ["read:artifacts"];

/**
 * Personal tokens are one kind in the backend: what used to be two tabs, "API
 * Keys" and "Access Tokens", listed the same `GET /api/v1/users/{id}/tokens`
 * and minted through the same `POST /api/v1/auth/tokens`, so every token
 * showed on both (web #1278). One list, one create flow.
 */
export default function AccessTokensPage() {
  const tk = useTranslations("accessTokens");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const availableScopes = SCOPES.filter(
    (s) => s.value !== "admin" || user?.is_admin
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [tokenName, setTokenName] = useState("");
  const [tokenExpiry, setTokenExpiry] = useState("90");
  const [tokenScopes, setTokenScopes] = useState<string[]>(DEFAULT_SCOPES);
  const [tokenRepoSelector, setTokenRepoSelector] = useState<RepoSelector>({});
  // The whole create response, not just the secret: the reveal also reports
  // the expiry the server stamped and whether the instance policy set it
  // (backend artifact-keeper#3460, #854).
  const [newlyCreatedToken, setNewlyCreatedToken] =
    useState<CreateAccessTokenResponse | null>(null);
  const [revokeTokenId, setRevokeTokenId] = useState<string | null>(null);

  const resetForm = () => {
    setTokenName("");
    setTokenScopes(DEFAULT_SCOPES);
    setTokenExpiry("90");
    setTokenRepoSelector({});
  };

  const { data: accessTokens = [], isLoading: tokensLoading, error, refetch } = useQuery({
    queryKey: ["profile", "access-tokens"],
    queryFn: () => profileApi.listAccessTokens(),
  });

  // The server version the sidebar shows, from the same cached `/health`
  // query. Personal tokens take a `repo_selector` only from backend 1.11.0
  // (artifact-keeper#4219); an unknown version keeps the selector off.
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => adminApi.getHealth(),
    staleTime: 5 * 60 * 1000,
  });
  const personalRepoSelector = backendAtLeast(
    health?.version,
    PERSONAL_TOKEN_REPO_SELECTOR_MIN
  );
  // Below this release only the admin-only service-account preview exists,
  // and for an admin its answer is the admin's own readable set (#1333)
  const personalPreview = backendAtLeast(
    health?.version,
    PERSONAL_TOKEN_PREVIEW_MIN
  );

  const createTokenMutation = useMutation({
    mutationFn: (data: CreateAccessTokenRequest) =>
      profileApi.createAccessToken(data),
    onSuccess: (result: CreateAccessTokenResponse) => {
      queryClient.invalidateQueries({
        queryKey: ["profile", "access-tokens"],
      });
      setNewlyCreatedToken(result);
      resetForm();
      toast.success(tk("accessTokenCreated_x2bO"));
    },
    // Backend 1.13.0 refuses an empty scope list with 400 "A token needs at
    // least one scope"; the form blocks that, and this shows the words if a
    // refusal comes back anyway (web #1279).
    onError: (err: unknown) =>
      toast.error(mintErrorMessage(err, "Failed to create access token")),
  });

  const revokeTokenMutation = useMutation({
    mutationFn: (id: string) => profileApi.deleteAccessToken(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["profile", "access-tokens"],
      });
      setRevokeTokenId(null);
      toast.success(tk("accessTokenRevoked_5aX6"));
    },
    onError: mutationErrorToast(tk("failedToRevokeAccess_oFep")),
  });

  const tokenColumns: DataTableColumn<AccessToken>[] = [
    {
      id: "name",
      header: tk("name_cJoj"),
      accessor: (t) => t.name,
      sortable: true,
      cell: (t) => (
        <div className="flex items-center gap-2">
          <Key className="size-3.5 text-muted-foreground" />
          <span className="font-medium text-sm">{t.name}</span>
          <TokenExpiredBadge expiresAt={t.expires_at} />
        </div>
      ),
    },
    { id: "prefix", header: tk("tokenPrefix_0pud"), cell: (t) => <TokenPrefix prefix={t.token_prefix} /> },
    { id: "scopes", header: tk("scopes_wjVA"), cell: (t) => <TokenScopeBadges scopes={t.scopes} /> },
    { id: "repo_access", header: tk("repoAccess_cZk7"), cell: renderRepoAccess },
    { id: "expires", header: tk("expires_qZvj"), accessor: (t) => t.expires_at ?? "", cell: (t) => <DateCell value={t.expires_at} /> },
    { id: "last_used", header: tk("lastUsed_7A0b"), accessor: (t) => t.last_used_at ?? "", cell: (t) => <DateCell value={t.last_used_at} /> },
    { id: "created", header: tk("created_rM9A"), accessor: (t) => t.created_at, sortable: true, cell: (t) => <DateCell value={t.created_at} /> },
    {
      id: "actions",
      header: "",
      cell: (t) => (
        <div className="flex justify-end">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-destructive hover:text-destructive"
                onClick={() => setRevokeTokenId(t.id)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{tk("revoke_Ccgd")}</TooltipContent>
          </Tooltip>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={tk("accessTokens_vmx2")}
        description={tk("personalTokensForThe_q8Wk")}
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" />
            {tk("createToken_LS9F")}
          </Button>
        }
      />

      <p className="text-sm text-muted-foreground" data-testid="access-tokens-summary">
        {personalRepoSelector
          ? "A token can do only what your account can. It can be limited to specific repositories."
          : "A token can do only what your account can, in every repository your account can reach."}
      </p>

      {accessTokens.length === 0 && !tokensLoading && !error ? (
        <EmptyState
          icon={Key}
          title={tk("noAccessTokens_59SZ")}
          description={tk("createAPersonalToken_koDj")}
        />
      ) : (
        <DataTable
          columns={tokenColumns}
          data={accessTokens}
          loading={tokensLoading}
          error={error}
          onRetry={refetch}
          rowKey={(t) => t.id}
          emptyMessage={tk("noAccessTokensFound_wNgB")}
        />
      )}

      <Dialog
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) {
            resetForm();
            setNewlyCreatedToken(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          {newlyCreatedToken ? (
            <TokenCreatedAlert
              title={tk("accessTokenCreated_7DXA")}
              description={tk("copyYourAccessToken_fQyB")}
              token={newlyCreatedToken.token}
              expiresAt={newlyCreatedToken.expires_at}
              policyApplied={newlyCreatedToken.policy_applied}
              onDone={() => {
                setCreateOpen(false);
                setNewlyCreatedToken(null);
              }}
            />
          ) : (
            <TokenCreateForm
              title={tk("createAccessToken_lJEg")}
              description={tk("generateAPersonalToken_27vI")}
              name={tokenName}
              onNameChange={setTokenName}
              namePlaceholder="e.g., CI/CD Pipeline"
              expiry={tokenExpiry}
              onExpiryChange={setTokenExpiry}
              scopes={tokenScopes}
              onScopesChange={setTokenScopes}
              availableScopes={availableScopes}
              isPending={createTokenMutation.isPending}
              onSubmit={() =>
                createTokenMutation.mutate({
                  name: tokenName,
                  expires_in_days:
                    tokenExpiry === "0" ? undefined : Number(tokenExpiry),
                  scopes: tokenScopes,
                  // Only a 1.11.0+ backend enforces it, and it refuses an
                  // empty one, so it goes only there and only with a filter.
                  ...(personalRepoSelector &&
                  selectorHasFilters(tokenRepoSelector)
                    ? { repo_selector: tokenRepoSelector }
                    : {}),
                })
              }
              onCancel={() => setCreateOpen(false)}
              submitLabel={tk("createToken_LS9F")}
              showRepoSelector={personalRepoSelector}
              repoSelectorPreview={
                personalPreview
                  ? profileApi.previewAccessTokenRepoSelector
                  : user?.is_admin
                    ? serviceAccountsApi.previewRepoSelector
                    : undefined
              }
              repoSelector={tokenRepoSelector}
              onRepoSelectorChange={setTokenRepoSelector}
              notice={
                personalRepoSelector ? undefined : (
                  <PersonalTokenScopeNote isAdmin={!!user?.is_admin} />
                )
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!revokeTokenId}
        onOpenChange={(o) => {
          if (!o) setRevokeTokenId(null);
        }}
        title={tk("revokeAccessToken_lUi4")}
        description={tk("thisWillPermanentlyInvalidate_vjz5")}
        confirmText={tk("revokeToken_sJMk")}
        danger
        loading={revokeTokenMutation.isPending}
        onConfirm={() => {
          if (revokeTokenId) revokeTokenMutation.mutate(revokeTokenId);
        }}
      />
    </div>
  );
}
