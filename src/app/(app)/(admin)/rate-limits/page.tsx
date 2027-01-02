"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { useAuth } from "@/providers/auth-provider";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Gauge, Info, Plus, Trash2, Loader2, User, Bot, Network } from "lucide-react";

import {
  rateLimitsApi,
  validateExemption,
  type ExemptionType,
  type RateLimitConfig,
  type RateLimitExemption,
} from "@/lib/api/rate-limits";
import { mutationErrorToast } from "@/lib/error-utils";

import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ListError } from "@/components/common/list-error";

export const RATE_LIMITS_QUERY_KEY = ["rate-limits"] as const;
export const RATE_LIMIT_EXEMPTIONS_QUERY_KEY = ["rate-limit-exemptions"] as const;

const TYPE_META: Record<
  ExemptionType,
  { label: string; icon: React.ComponentType<{ className?: string }>; placeholder: string }
> = {
  username: { label: "Username", icon: User, placeholder: "ci-bot" },
  service_account: { label: "Service account", icon: Bot, placeholder: "deploy-sa" },
  cidr: { label: "CIDR range", icon: Network, placeholder: "10.0.0.0/8" },
};

function rate(window: { limit: number; window_secs: number }): string {
  if (window.window_secs <= 0) return `${window.limit} requests`;
  return `${window.limit} requests / ${window.window_secs}s`;
}

// -- Current configuration card --

function ConfigCard({
  config,
  isLoading,
  isError,
}: {
  config: RateLimitConfig | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  const t = useTranslations("rateLimits");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("currentRateLimits_e5dT")}</CardTitle>
        <CardDescription>
          {t("effectivePerWindowRequest_Gb1b")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
        {!isLoading && (isError || !config) && (
          <p className="text-sm text-muted-foreground">
            {t("rateLimitConfigurationIs_uYZE")}
          </p>
        )}
        {!isLoading && config && (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-muted-foreground">{t("authentication_7hrP")}</dt>
              <dd className="text-sm font-medium">{rate(config.auth)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">API</dt>
              <dd className="text-sm font-medium">{rate(config.api)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("search_vOBk")}</dt>
              <dd className="text-sm font-medium">{rate(config.search)}</dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="text-xs text-muted-foreground">
                {t("serviceAccountsGloballyExempt_ZWvc")}
              </dt>
              <dd className="text-sm font-medium">
                {config.exempt_service_accounts ? "Yes" : "No"}
              </dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

// -- Add exemption dialog --

function AddExemptionDialog({ disabled }: { disabled: boolean }) {
  const t = useTranslations("rateLimits");
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ExemptionType>("username");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  // Validation error associated with the value input via aria-describedby so it
  // is announced rather than only surfaced in a toast. (review fix #465)
  const [valueError, setValueError] = useState<string | null>(null);

  const addMutation = useMutation({
    mutationFn: () => rateLimitsApi.addExemption({ type, value, note }),
    onSuccess: () => {
      toast.success(t("exemptionAdded_7ocE"));
      queryClient.invalidateQueries({ queryKey: RATE_LIMIT_EXEMPTIONS_QUERY_KEY });
      setOpen(false);
      setValue("");
      setNote("");
      setType("username");
      setValueError(null);
    },
    onError: mutationErrorToast(t("failedToAddExemption_Q14o")),
  });

  function handleSubmit() {
    const error = validateExemption({ type, value, note });
    if (error) {
      setValueError(error);
      return;
    }
    setValueError(null);
    addMutation.mutate();
  }

  const meta = TYPE_META[type];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={disabled}>
          <Plus className="size-4 mr-1.5" />
          {t("addExemption_pBSw")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("addRateLimitExemption_UruG")}</DialogTitle>
          <DialogDescription>
            {t("exemptAUserService_omIR")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="exemption-type">{t("type_Pet0")}</Label>
            <Select value={type} onValueChange={(v) => setType(v as ExemptionType)}>
              <SelectTrigger id="exemption-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="username">{t("username_hMKQ")}</SelectItem>
                <SelectItem value="service_account">{t("serviceAccount_3O0y")}</SelectItem>
                <SelectItem value="cidr">{t("cidrRange_qllu")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="exemption-value">{meta.label}</Label>
            <Input
              id="exemption-value"
              placeholder={meta.placeholder}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (valueError) setValueError(null);
              }}
              aria-invalid={valueError != null}
              aria-describedby="exemption-value-error"
            />
            {/* Persistent live region so the validation error is announced and
                stays associated with the input. */}
            <p
              id="exemption-value-error"
              role="alert"
              className="min-h-[1rem] text-sm text-destructive"
            >
              {valueError}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="exemption-note">{t("noteOptional_TjlW")}</Label>
            <Input
              id="exemption-note"
              placeholder={t("whyIsThisExempt_bVq0")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={addMutation.isPending}
          >
            {t("cancel_d9SE")}
          </Button>
          <Button onClick={handleSubmit} disabled={addMutation.isPending}>
            {addMutation.isPending && (
              <Loader2 className="size-4 mr-2 animate-spin" />
            )}
            {t("addExemption_pBSw")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// -- Exemptions table --

function ExemptionsTable({
  exemptions,
  isLoading,
  error,
  onRetry,
}: {
  exemptions: RateLimitExemption[] | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => unknown;
}) {
  const t = useTranslations("rateLimits");
  const queryClient = useQueryClient();
  const [pendingDelete, setPendingDelete] = useState<RateLimitExemption | null>(null);

  const removeMutation = useMutation({
    mutationFn: (id: string) => rateLimitsApi.removeExemption(id),
    onSuccess: () => {
      toast.success(t("exemptionRemoved_AYZk"));
      queryClient.invalidateQueries({ queryKey: RATE_LIMIT_EXEMPTIONS_QUERY_KEY });
      setPendingDelete(null);
    },
    onError: mutationErrorToast(t("failedToRemoveExemption_ASvv")),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error && !exemptions) {
    return (
      <ListError
        title="Exemptions unavailable"
        message="Unable to load rate-limit exemptions. This server may not support managing exemptions through the UI yet."
        error={error}
        onRetry={onRetry}
      />
    );
  }

  if (!exemptions || exemptions.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        {t("noRateLimitExemptions_fX1T")}
      </p>
    );
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("type_Pet0")}</TableHead>
            <TableHead>{t("value_jc4X")}</TableHead>
            <TableHead>{t("note_LJJO")}</TableHead>
            <TableHead>{t("source_baE6")}</TableHead>
            <TableHead className="w-[1%]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {exemptions.map((ex) => {
            const meta = TYPE_META[ex.type];
            const Icon = meta.icon;
            return (
              <TableRow key={ex.id}>
                <TableCell>
                  <span className="flex items-center gap-1.5 text-sm">
                    <Icon className="size-3.5 text-muted-foreground" />
                    {meta.label}
                  </span>
                </TableCell>
                <TableCell className="font-mono text-sm">{ex.value}</TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {ex.note || "—"}
                </TableCell>
                <TableCell>
                  {ex.source_env ? (
                    <Badge variant="secondary">{t("environment_1EOh")}</Badge>
                  ) : (
                    <Badge variant="outline">{t("manual_ToNv")}</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t("removeExemption_TCBa", { value: ex.value })}
                    disabled={ex.source_env}
                    title={
                      ex.source_env
                        ? "Configured via environment variable, edit server config to change"
                        : "Remove exemption"
                    }
                    onClick={() => setPendingDelete(ex)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeExemption_6seM")}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete &&
                `${TYPE_META[pendingDelete.type].label} "${pendingDelete.value}" will be subject to rate limits again.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeMutation.isPending}>
              {t("cancel_d9SE")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (pendingDelete) removeMutation.mutate(pendingDelete.id);
              }}
              disabled={removeMutation.isPending}
            >
              {removeMutation.isPending && (
                <Loader2 className="size-4 mr-2 animate-spin" />
              )}
              {t("remove_6WOQ")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// -- Page --

export default function RateLimitsPage() {
  const t = useTranslations("rateLimits");
  const { user } = useAuth();

  const configQuery = useQuery({
    queryKey: RATE_LIMITS_QUERY_KEY,
    queryFn: () => rateLimitsApi.getConfig(),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const exemptionsQuery = useQuery({
    queryKey: RATE_LIMIT_EXEMPTIONS_QUERY_KEY,
    queryFn: () => rateLimitsApi.listExemptions(),
    retry: false,
    staleTime: 60 * 1000,
  });

  if (!user?.is_admin) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("rateLimits_9Rg2")} />
        <Alert variant="destructive">
          <AlertTitle>{t("accessDenied_Fke5")}</AlertTitle>
          <AlertDescription>
            {t("youMustBeAn_q6kO")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("rateLimits_9Rg2")}
        description={t("viewRequestRateLimits_Hhyn")}
        actions={
          <span className="flex items-center gap-2 text-muted-foreground">
            <Gauge className="size-5" />
          </span>
        }
      />

      <Alert>
        <Info className="size-4" />
        <AlertTitle>{t("aboutExemptions_V9f6")}</AlertTitle>
        <AlertDescription>
          Exempt principals bypass rate limiting entirely. Entries marked
          Environment come from server configuration and are read-only here.
        </AlertDescription>
      </Alert>

      <ConfigCard
        config={configQuery.data}
        isLoading={configQuery.isLoading}
        isError={configQuery.isError}
      />

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="text-base">{t("exemptions_b5me")}</CardTitle>
            <CardDescription>
              {t("usersServiceAccountsAnd_0BTz")}
            </CardDescription>
          </div>
          {/* No released server has the exemption endpoints (#1470). */}
          <AddExemptionDialog disabled={!exemptionsQuery.isSuccess} />
        </CardHeader>
        <CardContent>
          <ExemptionsTable
            exemptions={exemptionsQuery.data}
            isLoading={exemptionsQuery.isLoading}
            error={exemptionsQuery.error}
            onRetry={exemptionsQuery.refetch}
          />
        </CardContent>
      </Card>
    </div>
  );
}
