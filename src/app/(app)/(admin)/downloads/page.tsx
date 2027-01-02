"use client";

import { useTranslations } from "next-intl";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Network, RefreshCw } from "lucide-react";

import {
  downloadsApi,
  groupDownloadsByIp,
  groupDownloadsByUser,
  isValidIp,
  DOWNLOADS_DEFAULT_PER_PAGE,
  DOWNLOADS_MAX_PER_PAGE,
  UNKNOWN_NETWORK,
  type DownloadRecord,
  type DownloadSource,
  type DownloadsQuery,
  type IpGroup,
  type UserGroup,
} from "@/lib/api/downloads";
import { isValidUuid } from "@/lib/api/audit";
import { useRepositoryLookup } from "@/hooks/use-repositories";

import { PageHeader } from "@/components/common/page-header";
import { DataTable, type DataTableColumn } from "@/components/common/data-table";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ListError } from "@/components/common/list-error";

export const DOWNLOADS_QUERY_KEY = ["admin-downloads"] as const;

type ViewMode = "events" | "by-ip" | "by-user";

interface DownloadFilters {
  artifact_id: string;
  user_id: string;
  ip: string;
  from: string;
  to: string;
  /** "" for both hosted downloads and proxy serves (#960). */
  source: "" | DownloadSource;
}

const EMPTY_FILTERS: DownloadFilters = {
  artifact_id: "",
  user_id: "",
  ip: "",
  from: "",
  to: "",
  source: "",
};

const ALL_SOURCES = "__all__";

/**
 * Convert the date-input values (yyyy-mm-dd, local time) to the inclusive
 * RFC 3339 bounds the backend expects: `from` is the start of the picked day,
 * `to` is the end of it.
 */
export function dateBoundsToIso(filters: Pick<DownloadFilters, "from" | "to">): {
  from?: string;
  to?: string;
} {
  return {
    from: filters.from
      ? new Date(`${filters.from}T00:00:00`).toISOString()
      : undefined,
    to: filters.to
      ? new Date(`${filters.to}T23:59:59.999`).toISOString()
      : undefined,
  };
}

/**
 * Route the applied filters to the most specific backend endpoint: an
 * exclusive IP filter goes through `/downloads/by-ip/{ip}`, an exclusive
 * user filter through `/downloads/by-user/{user_id}`, anything else through
 * the general listing (which accepts both as query filters).
 */
export function fetchDownloads(
  filters: DownloadFilters,
  page: number,
  perPage: number
) {
  const base: DownloadsQuery = {
    page,
    per_page: perPage,
    artifact_id: filters.artifact_id || undefined,
    source: filters.source || undefined,
    ...dateBoundsToIso(filters),
  };
  const ip = filters.ip.trim();
  const userId = filters.user_id.trim();
  if (ip && !userId) {
    return downloadsApi.listByIp(ip, { ...base, user_id: undefined });
  }
  if (userId && !ip) {
    return downloadsApi.listByUser(userId, base);
  }
  return downloadsApi.list({
    ...base,
    ip: ip || undefined,
    user_id: userId || undefined,
  });
}

function truncateId(id: string): string {
  return id.length > 13 ? `${id.slice(0, 13)}…` : id;
}

/**
 * What a download fetched, as one cell (#960). Since backend 1.11.0 the
 * listing includes proxy pull-through serves, which have no artifact row
 * (`artifact_id` null), so a row is described by its repository and path,
 * with the artifact id underneath when there is one. A row from an older
 * backend carries only the artifact id.
 */
export function DownloadItemCell({
  record,
  repositoryKey,
}: {
  record: DownloadRecord;
  repositoryKey?: string;
}) {
  const repo =
    repositoryKey ??
    (record.repository_id ? truncateId(record.repository_id) : null);
  if (!record.path) {
    return record.artifact_id ? (
      <span className="font-mono text-xs" title={record.artifact_id}>
        {truncateId(record.artifact_id)}
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  }
  return (
    <div className="min-w-0 max-w-[360px]">
      {repo && (
        <span
          className="block text-xs text-muted-foreground"
          title={record.repository_id ?? undefined}
        >
          {repo}
        </span>
      )}
      <span className="block truncate font-mono text-xs" title={record.path}>
        {record.path}
      </span>
      {record.artifact_id && (
        <span
          className="block font-mono text-[11px] text-muted-foreground"
          title={record.artifact_id}
        >
          {truncateId(record.artifact_id)}
        </span>
      )}
    </div>
  );
}

function truncateText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export default function DownloadsPage() {
  // useSearchParams requires a Suspense boundary during prerendering.
  return (
    <Suspense fallback={null}>
      <DownloadsContent />
    </Suspense>
  );
}

function DownloadsContent() {
  const t = useTranslations("downloads");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  // Deep link from an artifact's detail (`?artifact_id=<uuid>`): start with
  // that artifact's downloads. A malformed id is ignored.
  const linkedArtifact = searchParams.get("artifact_id")?.trim() ?? "";
  const initialFilters: DownloadFilters = isValidUuid(linkedArtifact)
    ? { ...EMPTY_FILTERS, artifact_id: linkedArtifact }
    : EMPTY_FILTERS;

  // -- view + pagination + filter state --
  const [view, setView] = useState<ViewMode>("events");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DOWNLOADS_DEFAULT_PER_PAGE);
  // Draft filters live in the inputs; applied filters drive the query. This
  // avoids firing a request per keystroke on the free-text filters.
  const [draft, setDraft] = useState<DownloadFilters>(initialFilters);
  const [applied, setApplied] = useState<DownloadFilters>(initialFilters);
  const [filterError, setFilterError] = useState<string | null>(null);

  const hasAppliedFilters = Object.values(applied).some((v) => v !== "");

  // -- queries --
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [...DOWNLOADS_QUERY_KEY, page, pageSize, applied],
    queryFn: () => fetchDownloads(applied, page, pageSize),
    enabled: !!user?.is_admin && view === "events",
    retry: false,
    placeholderData: (prev) => prev,
  });

  // Proxy rows carry only a repository id; show its key when known.
  const repositoriesById = useRepositoryLookup(
    (data?.downloads ?? []).map((d) => d.repository_id),
  );

  // The grouped topology views aggregate client-side over the most recent
  // matching events (the backend endpoints return attributed rows, not
  // aggregates), so fetch one max-size page for them.
  const {
    data: sample,
    isLoading: sampleLoading,
    error: sampleError,
    refetch: refetchSample,
  } = useQuery({
    queryKey: [...DOWNLOADS_QUERY_KEY, "sample", applied],
    queryFn: () => fetchDownloads(applied, 1, DOWNLOADS_MAX_PER_PAGE),
    enabled: !!user?.is_admin && view !== "events",
    retry: false,
    placeholderData: (prev) => prev,
  });

  const ipGroups = useMemo(
    () => groupDownloadsByIp(sample?.downloads ?? []),
    [sample]
  );
  const userGroups = useMemo(
    () => groupDownloadsByUser(sample?.downloads ?? []),
    [sample]
  );
  const sampleTruncated =
    sample != null && sample.total > sample.downloads.length;

  function applyFilters() {
    const artifactId = draft.artifact_id.trim();
    const userId = draft.user_id.trim();
    if (artifactId && !isValidUuid(artifactId)) {
      setFilterError("Artifact ID must be a UUID");
      return;
    }
    if (userId && !isValidUuid(userId)) {
      setFilterError("User ID must be a UUID");
      return;
    }
    const ip = draft.ip.trim();
    if (ip && !isValidIp(ip)) {
      setFilterError("Client IP must be a complete IPv4 or IPv6 address");
      return;
    }
    setFilterError(null);
    setApplied({ ...draft, artifact_id: artifactId, user_id: userId, ip });
    setPage(1);
  }

  /** The source filter applies as soon as it is picked, like a tab. */
  function changeSource(value: string) {
    const source: DownloadFilters["source"] =
      value === "hosted" || value === "proxy" ? value : "";
    setDraft({ ...draft, source });
    setApplied({ ...applied, source });
    setPage(1);
  }

  function clearFilters() {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setFilterError(null);
    setPage(1);
  }

  /** Drill into one network location from the topology view. */
  function drillIntoIp(ip: string) {
    const next = { ...applied, ip };
    setDraft(next);
    setApplied(next);
    setPage(1);
    setView("events");
  }

  /** Drill into one user's activity from the by-user view. */
  function drillIntoUser(userId: string) {
    const next = { ...applied, user_id: userId };
    setDraft(next);
    setApplied(next);
    setPage(1);
    setView("events");
  }

  const eventColumns: DataTableColumn<DownloadRecord>[] = [
    {
      id: "downloaded_at",
      header: t("time_bILm"),
      accessor: (r) => r.downloaded_at,
      cell: (r) => (
        <span className="whitespace-nowrap text-sm" title={r.downloaded_at}>
          {new Date(r.downloaded_at).toLocaleString()}
        </span>
      ),
      sortable: true,
    },
    {
      id: "user",
      header: t("user_n4oj"),
      accessor: (r) => r.username ?? "",
      cell: (r) => {
        if (!r.user_id) {
          return <span className="text-muted-foreground">{t("anonymous_CpL6")}</span>;
        }
        return r.username ? (
          <span title={r.user_id}>{r.username}</span>
        ) : (
          <span className="font-mono text-xs" title={r.user_id}>
            {truncateId(r.user_id)}
          </span>
        );
      },
      sortable: true,
    },
    {
      id: "ip_address",
      header: "IP",
      accessor: (r) => r.ip_address ?? "",
      cell: (r) => (
        <span className="font-mono text-xs">{r.ip_address ?? "—"}</span>
      ),
      sortable: true,
    },
    {
      id: "source",
      header: t("source_baE6"),
      accessor: (r) => r.source,
      cell: (r) => (
        <Badge variant={r.source === "proxy" ? "outline" : "secondary"}>
          {r.source === "proxy" ? "Proxy" : "Hosted"}
        </Badge>
      ),
      sortable: true,
    },
    {
      id: "artifact",
      header: t("artifact_qneL"),
      cell: (r) => (
        <DownloadItemCell
          record={r}
          repositoryKey={
            r.repository_id ? repositoriesById.get(r.repository_id)?.key : undefined
          }
        />
      ),
    },
    {
      id: "user_agent",
      header: t("userAgent_282A"),
      className: "max-w-[260px]",
      cell: (r) => (
        <span
          className="block truncate text-xs text-muted-foreground"
          title={r.user_agent ?? undefined}
        >
          {r.user_agent ? truncateText(r.user_agent, 80) : "—"}
        </span>
      ),
    },
  ];

  const ipColumns: DataTableColumn<IpGroup>[] = [
    {
      id: "ip",
      header: "IP",
      accessor: (g) => g.ip,
      cell: (g) =>
        g.ip === UNKNOWN_NETWORK ? (
          <span className="text-muted-foreground">{t("unknown_UNi0")}</span>
        ) : (
          <span className="font-mono text-xs">{g.ip}</span>
        ),
      sortable: true,
    },
    {
      id: "subnet",
      header: t("subnet_Nnjx"),
      accessor: (g) => g.subnet,
      cell: (g) => <Badge variant="secondary">{g.subnet}</Badge>,
      sortable: true,
    },
    {
      id: "downloads",
      header: t("downloads_qGLC"),
      accessor: (g) => g.downloads,
      cell: (g) => <span className="tabular-nums">{g.downloads}</span>,
      sortable: true,
    },
    {
      id: "users",
      header: t("users_VKxg"),
      accessor: (g) => g.unique_users,
      cell: (g) => (
        <span className="tabular-nums">
          {g.unique_users}
          {g.has_anonymous && (
            <span className="ml-1 text-xs text-muted-foreground">{t("anon_KVlf")}</span>
          )}
        </span>
      ),
      sortable: true,
    },
    {
      id: "artifacts",
      header: t("artifacts_pbef"),
      accessor: (g) => g.unique_artifacts,
      cell: (g) => <span className="tabular-nums">{g.unique_artifacts}</span>,
      sortable: true,
    },
    {
      id: "last",
      header: t("lastDownload_507F"),
      accessor: (g) => g.last_downloaded_at,
      cell: (g) => (
        <span className="whitespace-nowrap text-sm" title={g.last_downloaded_at}>
          {new Date(g.last_downloaded_at).toLocaleString()}
        </span>
      ),
      sortable: true,
    },
    {
      id: "actions",
      header: "",
      cell: (g) =>
        g.ip !== UNKNOWN_NETWORK ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("viewDownloadsFrom_KYJf", { ip: g.ip })}
            onClick={() => drillIntoIp(g.ip)}
          >
            {t("viewEvents_Volg")}
          </Button>
        ) : null,
    },
  ];

  const userColumns: DataTableColumn<UserGroup>[] = [
    {
      id: "user",
      header: t("user_n4oj"),
      accessor: (g) => g.username ?? "",
      cell: (g) => {
        if (!g.user_id) {
          return <span className="text-muted-foreground">{t("anonymous_CpL6")}</span>;
        }
        return g.username ? (
          <span title={g.user_id}>{g.username}</span>
        ) : (
          <span className="font-mono text-xs" title={g.user_id}>
            {truncateId(g.user_id)}
          </span>
        );
      },
      sortable: true,
    },
    {
      id: "downloads",
      header: t("downloads_qGLC"),
      accessor: (g) => g.downloads,
      cell: (g) => <span className="tabular-nums">{g.downloads}</span>,
      sortable: true,
    },
    {
      id: "ips",
      header: t("ips_NRY4"),
      accessor: (g) => g.unique_ips,
      cell: (g) => <span className="tabular-nums">{g.unique_ips}</span>,
      sortable: true,
    },
    {
      id: "artifacts",
      header: t("artifacts_pbef"),
      accessor: (g) => g.unique_artifacts,
      cell: (g) => <span className="tabular-nums">{g.unique_artifacts}</span>,
      sortable: true,
    },
    {
      id: "last",
      header: t("lastDownload_507F"),
      accessor: (g) => g.last_downloaded_at,
      cell: (g) => (
        <span className="whitespace-nowrap text-sm" title={g.last_downloaded_at}>
          {new Date(g.last_downloaded_at).toLocaleString()}
        </span>
      ),
      sortable: true,
    },
    {
      id: "actions",
      header: "",
      cell: (g) => {
        const uid = g.user_id;
        return uid ? (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`View downloads by ${g.username ?? uid}`}
            onClick={() => drillIntoUser(uid)}
          >
            {t("viewEvents_Volg")}
          </Button>
        ) : null;
      },
    },
  ];

  if (!user?.is_admin) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("downloads_qGLC")} />
        <Alert variant="destructive">
          <AlertTitle>{t("accessDenied_Fke5")}</AlertTitle>
          <AlertDescription>
            {t("youMustBeAn_OCfz")}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const viewError = view === "events" ? error : sampleError;
  const viewData = view === "events" ? data : sample;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("downloads_qGLC")}
        description={t("attributedDownloadEventsWho_wnOU")}
        actions={
          <div className="flex items-center gap-2">
            <Network className="size-5 text-muted-foreground" />
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={t("refreshDownloads_ukes")}
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: DOWNLOADS_QUERY_KEY })
              }
            >
              <RefreshCw
                className={`size-4 ${isFetching ? "animate-spin" : ""}`}
              />
            </Button>
          </div>
        }
      />

      {/* Filters */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="downloads-filter-artifact-id">{t("artifactId_ym6S")}</Label>
            <Input
              id="downloads-filter-artifact-id"
              className="w-[280px] font-mono"
              placeholder={t("uuidOfTheArtifact_FaNW")}
              value={draft.artifact_id}
              onChange={(e) => {
                setDraft({ ...draft, artifact_id: e.target.value });
                if (filterError) setFilterError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
              aria-invalid={filterError != null}
              aria-describedby="downloads-filter-error"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="downloads-filter-user-id">{t("userId_I79J")}</Label>
            <Input
              id="downloads-filter-user-id"
              className="w-[280px] font-mono"
              placeholder={t("uuidOfTheDownloader_RbtZ")}
              value={draft.user_id}
              onChange={(e) => {
                setDraft({ ...draft, user_id: e.target.value });
                if (filterError) setFilterError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
              aria-invalid={filterError != null}
              aria-describedby="downloads-filter-error"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="downloads-filter-ip">{t("clientIp_ZTY9")}</Label>
            <Input
              id="downloads-filter-ip"
              className="w-[180px] font-mono"
              placeholder="e.g. 10.0.0.12"
              value={draft.ip}
              onChange={(e) => {
                setDraft({ ...draft, ip: e.target.value });
                if (filterError) setFilterError(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
              aria-invalid={filterError != null}
              aria-describedby="downloads-filter-error"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="downloads-filter-from">{t("from_P2YF")}</Label>
            <Input
              id="downloads-filter-from"
              type="date"
              className="w-[150px]"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="downloads-filter-to">{t("to_rnnq")}</Label>
            <Input
              id="downloads-filter-to"
              type="date"
              className="w-[150px]"
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="downloads-filter-source">{t("source_baE6")}</Label>
            <Select
              value={applied.source || ALL_SOURCES}
              onValueChange={changeSource}
            >
              <SelectTrigger
                id="downloads-filter-source"
                className="w-[150px]"
                aria-label={t("source_baE6")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SOURCES}>{t("hostedAndProxy_eImU")}</SelectItem>
                <SelectItem value="hosted">{t("hostedOnly_pYUW")}</SelectItem>
                <SelectItem value="proxy">{t("proxyOnly_Vyvz")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={applyFilters}>{t("applyFilters_ayp4")}</Button>
          {hasAppliedFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              {t("clearFilters_QSIm")}
            </Button>
          )}
        </div>
        {/* Persistent live region so the validation error is announced and
            stays associated with the validated inputs. */}
        <p
          id="downloads-filter-error"
          role="alert"
          className="min-h-[1rem] text-sm text-destructive"
        >
          {filterError}
        </p>
      </div>

      {/* View switch */}
      <Tabs value={view} onValueChange={(v) => setView(v as ViewMode)}>
        <TabsList>
          <TabsTrigger value="events">{t("events_xUl7")}</TabsTrigger>
          <TabsTrigger value="by-ip">{t("byIpSubnet_JaLg")}</TabsTrigger>
          <TabsTrigger value="by-user">{t("byUser_xzAs")}</TabsTrigger>
        </TabsList>
      </Tabs>

      {viewError && (
        <ListError
          className="rounded-md border"
          title="Download attribution unavailable"
          message="Unable to load download events. This server may not support the download-attribution endpoints yet, or the request failed."
          error={viewError}
          onRetry={view === "events" ? refetch : refetchSample}
          stale={!!viewData}
          onPreviousPage={view === "events" && page > 1 ? () => setPage(page - 1) : undefined}
        />
      )}
      {viewError && !viewData ? null : view === "events" ? (
        <DataTable
          columns={eventColumns}
          data={data?.downloads ?? []}
          total={data?.total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          pageSizeOptions={[20, 50, 100]}
          loading={isLoading}
          emptyMessage={t("noDownloadsRecorded_dTXA")}
          rowKey={(r) =>
            `${r.source}:${r.artifact_id ?? `${r.repository_id}:${r.path}`}:${r.downloaded_at}:${r.ip_address}`
          }
        />
      ) : (
        <div className="space-y-2">
          {sampleTruncated && sample && (
            <p className="text-sm text-muted-foreground">
              {t("groupedOverTheMost_xq5q", { length: sample.downloads.length, total: sample.total })}
            </p>
          )}
          {view === "by-ip" ? (
            <DataTable
              columns={ipColumns}
              data={ipGroups}
              loading={sampleLoading}
              emptyMessage={t("noDownloadsRecorded_dTXA")}
              rowKey={(g) => g.ip}
            />
          ) : (
            <DataTable
              columns={userColumns}
              data={userGroups}
              loading={sampleLoading}
              emptyMessage={t("noDownloadsRecorded_dTXA")}
              rowKey={(g) => g.user_id ?? "anonymous"}
            />
          )}
        </div>
      )}
    </div>
  );
}
