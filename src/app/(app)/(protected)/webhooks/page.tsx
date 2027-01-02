"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  RefreshCw,
  Trash2,
  Zap,
  History,
  Play,
  Pause,
  Send,
  RotateCcw,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";

import { webhooksApi } from "@/lib/api/webhooks";
import { mutationErrorToast } from "@/lib/error-utils";
import { useAuth } from "@/providers/auth-provider";
import type {
  Webhook as WebhookType,
  WebhookDelivery,
  WebhookEvent,
  CreateWebhookRequest,
} from "@/lib/api/webhooks";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { StatusBadge } from "@/components/common/status-badge";
import { EmptyState } from "@/components/common/empty-state";
import { ListTruncationNotice } from "@/components/common/list-truncation-notice";
import { ListError } from "@/components/common/list-error";

// -- constants --

const WEBHOOK_EVENTS: { value: WebhookEvent; label: string }[] = [
  { value: "artifact_uploaded", label: "Artifact Uploaded" },
  { value: "artifact_deleted", label: "Artifact Deleted" },
  { value: "repository_created", label: "Repository Created" },
  { value: "repository_deleted", label: "Repository Deleted" },
  { value: "user_created", label: "User Created" },
  { value: "user_deleted", label: "User Deleted" },
  { value: "build_started", label: "Build Started" },
  { value: "build_completed", label: "Build Completed" },
  { value: "build_failed", label: "Build Failed" },
  { value: "age_gate_queued", label: "Age Gate Queued" },
  { value: "age_gate_approved", label: "Age Gate Approved" },
  { value: "age_gate_rejected", label: "Age Gate Rejected" },
  { value: "age_gate_reopened", label: "Age Gate Reopened" },
];

function eventColor(event: string): "green" | "red" | "blue" | "default" {
  if (
    event.includes("deleted") ||
    event.includes("failed") ||
    event.includes("rejected")
  )
    return "red";
  if (
    event.includes("created") ||
    event.includes("uploaded") ||
    event.includes("completed") ||
    event.includes("approved")
  )
    return "green";
  if (event.includes("started")) return "blue";
  return "default";
}

const EVENT_BADGE_CLASSES: Record<string, string> = {
  green:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  red: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  blue: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  default: "bg-secondary text-secondary-foreground",
};

// -- page --

export default function WebhooksPage() {
  const t = useTranslations("webhooks");
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // Others may read the webhooks of their repositories and the deliveries; the
  // server refuses them everything else (#1472).
  const isAdmin = !!user?.is_admin;

  const [createOpen, setCreateOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deliveryWebhook, setDeliveryWebhook] = useState<WebhookType | null>(
    null
  );

  // create form state
  const [formName, setFormName] = useState("");
  const [formUrl, setFormUrl] = useState("");
  const [formEvents, setFormEvents] = useState<WebhookEvent[]>([]);
  const [formSecret, setFormSecret] = useState("");

  // -- queries --
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["webhooks"],
    queryFn: () => webhooksApi.list({ per_page: 100 }),
  });

  const {
    data: deliveries,
    isLoading: deliveriesLoading,
    error: deliveriesError,
    refetch: refetchDeliveries,
  } = useQuery({
    queryKey: ["webhook-deliveries", deliveryWebhook?.id],
    queryFn: () =>
      webhooksApi.listDeliveries(deliveryWebhook!.id, { per_page: 50 }),
    enabled: !!deliveryWebhook,
  });

  // -- mutations --
  const createMutation = useMutation({
    mutationFn: (values: CreateWebhookRequest) => webhooksApi.create(values),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["webhooks"] });
      setCreateOpen(false);
      resetForm();
      toast.success(t("Webhook created"));
    },
    onError: mutationErrorToast(t("Failed to create webhook")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => webhooksApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["webhooks"] });
      setDeleteId(null);
      toast.success(t("Webhook deleted"));
    },
    onError: mutationErrorToast(t("Failed to delete webhook")),
  });

  const enableMutation = useMutation({
    mutationFn: (id: string) => webhooksApi.enable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["webhooks"] });
      toast.success(t("Webhook enabled"));
    },
    onError: mutationErrorToast(t("Failed to enable webhook")),
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => webhooksApi.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["webhooks"] });
      toast.success(t("Webhook disabled"));
    },
    onError: mutationErrorToast(t("Failed to disable webhook")),
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => webhooksApi.test(id),
    onSuccess: (result) => {
      if (result.success) {
        toast.success(t("Test succeeded (HTTP {status})", { status: result.status_code ?? "" }));
      } else {
        toast.warning(
          t("Test failed: {error}", {
            error: result.error || `HTTP ${result.status_code}`,
          })
        );
      }
      queryClient.invalidateQueries({ queryKey: ["webhook-deliveries"] });
    },
    onError: mutationErrorToast(t("Failed to send test")),
  });

  const redeliverMutation = useMutation({
    mutationFn: ({
      webhookId,
      deliveryId,
    }: {
      webhookId: string;
      deliveryId: string;
    }) => webhooksApi.redeliver(webhookId, deliveryId),
    // A failed attempt is a 200 too, with the reason in the delivery (#1407).
    onSuccess: (delivery) => {
      if (delivery.success) {
        toast.success(t("Redelivery sent"));
      } else {
        const detail = delivery.response_status
          ? `HTTP ${delivery.response_status}`
          : delivery.response_body || "no response";
        toast.warning(t("Redelivery failed: {detail}", { detail }));
      }
      queryClient.invalidateQueries({ queryKey: ["webhook-deliveries"] });
    },
    onError: mutationErrorToast(t("Failed to redeliver")),
  });

  const resetForm = () => {
    setFormName("");
    setFormUrl("");
    setFormEvents([]);
    setFormSecret("");
  };

  const toggleEvent = (event: WebhookEvent) => {
    setFormEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    );
  };

  const webhooks = data?.items ?? [];
  const enabledCount = webhooks.filter((w) => w.is_enabled).length;

  // -- columns --
  const columns: DataTableColumn<WebhookType>[] = [
    {
      id: "name",
      header: t("name_cJoj"),
      accessor: (w) => w.name,
      sortable: true,
      cell: (w) => (
        <div className="flex items-center gap-2">
          <Send className="size-3.5 text-muted-foreground" />
          <span className="font-medium text-sm">{w.name}</span>
          {!w.is_enabled && (
            <Badge variant="secondary" className="text-xs">
              {t("disabled_9PRH")}
            </Badge>
          )}
        </div>
      ),
    },
    {
      id: "url",
      header: "URL",
      accessor: (w) => w.url,
      cell: (w) => (
        <span className="text-sm text-muted-foreground truncate max-w-[200px] block">
          {w.url}
        </span>
      ),
    },
    {
      id: "events",
      header: t("events_xUl7"),
      cell: (w) => (
        <div className="flex flex-wrap gap-1">
          {w.events.map((e) => (
            <span
              key={e}
              className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${EVENT_BADGE_CLASSES[eventColor(e)]}`}
            >
              {e.replace(/_/g, " ")}
            </span>
          ))}
        </div>
      ),
    },
    {
      id: "status",
      header: t("status_uufV"),
      cell: (w) => (
        <StatusBadge
          status={w.is_enabled ? "Active" : "Disabled"}
          color={w.is_enabled ? "green" : "default"}
        />
      ),
    },
    {
      id: "last_triggered",
      header: t("lastTriggered_vUuS"),
      accessor: (w) => w.last_triggered_at ?? "",
      cell: (w) => (
        <span className="text-sm text-muted-foreground">
          {w.last_triggered_at
            ? new Date(w.last_triggered_at).toLocaleString()
            : "Never"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "",
      cell: (w) => (
        <div
          className="flex items-center gap-1 justify-end"
          onClick={(e) => e.stopPropagation()}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={() => setDeliveryWebhook(w)}
              >
                <History className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("viewDeliveries_EBFy")}</TooltipContent>
          </Tooltip>
          {isAdmin && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => testMutation.mutate(w.id)}
                  >
                    <Zap className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("sendTest_Groz")}</TooltipContent>
              </Tooltip>
              {w.is_enabled ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => disableMutation.mutate(w.id)}
                    >
                      <Pause className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("disable_mn1O")}</TooltipContent>
                </Tooltip>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => enableMutation.mutate(w.id)}
                    >
                      <Play className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("enable_IAY6")}</TooltipContent>
                </Tooltip>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setDeleteId(w.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("delete_9v2S")}</TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("webhooks_f4tp")}
        description={t("manageWebhooksForEvent_7p3Q")}
        actions={
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() =>
                    queryClient.invalidateQueries({ queryKey: ["webhooks"] })
                  }
                >
                  <RefreshCw
                    className={`size-4 ${isFetching ? "animate-spin" : ""}`}
                  />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t("refresh_VuO6")}</TooltipContent>
            </Tooltip>
            {isAdmin && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                {t("createWebhook_DnOO")}
              </Button>
            )}
          </div>
        }
      />

      {/* Stats cards */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="py-4">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Total</p>
              <p className="text-2xl font-semibold">{data ? webhooks.length : "-"}</p>
            </div>
            <Send className="size-8 text-muted-foreground/30" />
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">{t("active_pzO4")}</p>
              <p className="text-2xl font-semibold text-emerald-600">
                {data ? enabledCount : "-"}
              </p>
            </div>
            <Play className="size-8 text-emerald-200" />
          </CardContent>
        </Card>
        <Card className="py-4">
          <CardContent className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">{t("disabled_9PRH")}</p>
              <p className="text-2xl font-semibold">
                {data ? webhooks.length - enabledCount : "-"}
              </p>
            </div>
            <Pause className="size-8 text-muted-foreground/30" />
          </CardContent>
        </Card>
      </div>

      {/* Table */}
      {webhooks.length === 0 && !isLoading && !error ? (
        <EmptyState
          icon={Webhook}
          title={t("noWebhooksConfigured_jLHd")}
          description={
            isAdmin
              ? t("createAWebhookTo_kgR7")
              : t("webhooksCreatedByAdministrators")
          }
          action={
            isAdmin && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" />
                {t("createWebhook_DnOO")}
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={webhooks}
          loading={isLoading}
          error={error}
          onRetry={refetch}
          rowKey={(w) => w.id}
          emptyMessage={t("noWebhooksFound_9AJq")}
        />
      )}
      <ListTruncationNotice
        shown={webhooks.length}
        total={data?.total ?? 0}
      />

      {/* -- Create Webhook Dialog -- */}
      <Dialog
        open={createOpen}
        onOpenChange={(o) => {
          setCreateOpen(o);
          if (!o) resetForm();
        }}
      >
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("createWebhook_DnOO")}</DialogTitle>
            <DialogDescription>
              {t("configureANewWebhook_f6wp")}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (formEvents.length === 0) {
                toast.error(t("Select at least one event"));
                return;
              }
              createMutation.mutate({
                name: formName,
                url: formUrl,
                events: formEvents,
                secret: formSecret || undefined,
              });
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="wh-name">{t("name_cJoj")}</Label>
              <Input
                id="wh-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder={t("eGSlackNotifications_jgt1")}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wh-url">{t("payloadUrl_oJf6")}</Label>
              <Input
                id="wh-url"
                type="url"
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://example.com/webhook"
                required
              />
            </div>
            <div className="space-y-3">
              <Label>{t("events_xUl7")}</Label>
              <div className="grid grid-cols-2 gap-2">
                {WEBHOOK_EVENTS.map((ev) => (
                  <label
                    key={ev.value}
                    className="flex items-center gap-2 text-sm"
                  >
                    <Checkbox
                      checked={formEvents.includes(ev.value)}
                      onCheckedChange={() => toggleEvent(ev.value)}
                    />
                    {ev.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="wh-secret">
                {t("secret_9Oeo")}{" "}
                <span className="text-muted-foreground font-normal">
                  {t("optional_sWx6")}
                </span>
              </Label>
              <Input
                id="wh-secret"
                type="password"
                value={formSecret}
                onChange={(e) => setFormSecret(e.target.value)}
                placeholder={t("sharedSecretForPayload_276h")}
              />
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  resetForm();
                }}
              >
                {t("cancel_d9SE")}
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Creating..." : "Create Webhook"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* -- Delivery History Sheet -- */}
      <Sheet
        open={!!deliveryWebhook}
        onOpenChange={(o) => {
          if (!o) setDeliveryWebhook(null);
        }}
      >
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {t("deliveries_Hlk6")} {deliveryWebhook?.name ?? ""}
            </SheetTitle>
            <SheetDescription>
              {t("recentWebhookDeliveryAttempts_QV1w")}
            </SheetDescription>
          </SheetHeader>
          <div className="p-4 space-y-3">
            {deliveriesLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : deliveriesError && !deliveries ? (
              <ListError error={deliveriesError} onRetry={refetchDeliveries} />
            ) : (deliveries?.items ?? []).length === 0 ? (
              <p className="text-center text-sm text-muted-foreground py-12">
                {t("noDeliveriesYet_Hzcu")}
              </p>
            ) : (
              (deliveries?.items ?? []).map((d: WebhookDelivery) => (
                <div
                  key={d.id}
                  className="rounded-lg border p-3 space-y-2"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${EVENT_BADGE_CLASSES[eventColor(d.event)]}`}
                    >
                      {d.event.replace(/_/g, " ")}
                    </span>
                    <StatusBadge
                      status={
                        d.success
                          ? `HTTP ${d.response_status}`
                          : d.response_status
                            ? `HTTP ${d.response_status}`
                            : "Failed"
                      }
                      color={d.success ? "green" : "red"}
                    />
                    <span className="text-xs text-muted-foreground ml-auto">
                      {new Date(d.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">
                      {t("attempts_Lv06", { attempts: d.attempts })}
                    </span>
                    {isAdmin && !d.success && deliveryWebhook && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs h-6"
                        onClick={() =>
                          redeliverMutation.mutate({
                            webhookId: deliveryWebhook.id,
                            deliveryId: d.id,
                          })
                        }
                        disabled={redeliverMutation.isPending}
                      >
                        <RotateCcw className="size-3 mr-1" />
                        {t("redeliver_Hej1")}
                      </Button>
                    )}
                  </div>
                  {d.response_body && (
                    <pre className="text-xs text-muted-foreground bg-muted rounded p-2 overflow-hidden text-ellipsis whitespace-pre-wrap max-h-20">
                      {d.response_body}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* -- Delete Confirm -- */}
      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(o) => {
          if (!o) setDeleteId(null);
        }}
        title={t("deleteWebhook_ALYV")}
        description={t("thisWillPermanentlyRemove_4Iwv")}
        confirmText={t("delete_9v2S")}
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteId) deleteMutation.mutate(deleteId);
        }}
      />
    </div>
  );
}
