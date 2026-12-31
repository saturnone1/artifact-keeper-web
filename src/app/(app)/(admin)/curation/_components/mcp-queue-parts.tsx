"use client";

import { useTranslations } from "next-intl";

import { SafeText } from "@/components/common/safe-text";
import { NAME_MAX_LENGTH } from "@/lib/untrusted-text";
import { useQuery } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { mcpApi } from "@/lib/api/mcp";
import { mcpKeys } from "@/lib/mcp/query-keys";
import { MCP_RISK_LEVEL_LABEL, type McpRiskLevel } from "@/lib/mcp/risk";
import type { McpCatalogItem, McpCatalogSummary } from "@/types/mcp";
import { diffVersion, plural, requestNote, summaryTransports, typosquatNote, unresolvedNote } from "./mcp-review-format";

/** Muted note for a surface the backend does not serve. */
export function McpNotAvailable({ what }: { what: string }) {
  const t = useTranslations("curation");
  return (
    <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
      {t("isNotAvailableOn_pElI", { what })}
    </p>
  );
}

const REVIEW_STATUS_VARIANT: Record<string, "destructive" | "secondary" | "outline"> = {
  blocked: "destructive",
  approved: "secondary",
};

export function McpReviewStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={REVIEW_STATUS_VARIANT[status] ?? "outline"} className="capitalize">
      {status === "review" ? "needs review" : status}
    </Badge>
  );
}

/**
 * The server-side signals of a catalog row: deny-list match, lookalike flag,
 * approval requests and unresolved packages. Everything comes from the
 * catalog item, never from the upstream document's own text.
 */
export function McpCatalogNotes({ item }: { item: McpCatalogItem }) {
  const t = useTranslations("curation");
  const typo = typosquatNote(item);
  const requested = requestNote(item);
  const unresolved = unresolvedNote(item);
  return (
    <>
      {item.denied && (
        <p className="mt-1 text-xs text-destructive">{t("matchesADenyGlob_u5vM")}</p>
      )}
      {typo && <SafeText as="p" max={NAME_MAX_LENGTH} className="mt-1 text-xs text-warning" value={typo} />}
      {requested && <SafeText as="p" className="mt-1 text-xs text-muted-foreground" value={requested} />}
      {unresolved && <p className="mt-1 text-xs text-warning">{unresolved}</p>}
      {item.evaluationReason && <SafeText as="p" className="mt-1 text-xs text-muted-foreground" value={`Reason: ${item.evaluationReason}`} />}
    </>
  );
}

/**
 * The tool diff of the row's ingested version (`GET .../capabilities/diff`,
 * the approval queue's use of it): `summary.text` against the previous
 * snapshot or version. Nothing while loading, when nothing was ingested, or
 * when there is no snapshot.
 */
export function McpCatalogToolDiff({ repoKey, item }: { repoKey: string; item: McpCatalogItem }) {
  const v = diffVersion(item);
  const { data } = useQuery({
    queryKey: [...mcpKeys.capabilities(repoKey, item.name, v?.version ?? ""), "diff"],
    queryFn: () => mcpApi.capabilitiesDiff(repoKey, item.name, v!.version),
    enabled: !!v,
    retry: false,
  });
  if (!data || data.summary.identical) return null;
  const destructive = data.summary.destructiveAdded.length > 0;
  return (
    <SafeText
      as="p"
      className={`text-xs ${destructive ? "text-destructive" : "text-warning"}`}
      value={data.summary.text}
    />
  );
}

/** Transport chips and the secret count of a catalog row's cached summary. */
export function McpSummaryChips({ summary }: { summary: McpCatalogSummary }) {
  return (
    <>
      {summaryTransports(summary).map((t) => (
        <Badge key={t.key} variant="outline" className="font-mono text-[11px]">
          {t.label}
        </Badge>
      ))}
      {summary.secretsCount > 0 && (
        <span
          className="inline-flex items-center gap-0.5 text-xs text-muted-foreground"
          aria-label={plural(summary.secretsCount, "secret")}
          title={plural(summary.secretsCount, "secret")}
        >
          <KeyRound className="size-3" aria-hidden="true" />
          {summary.secretsCount}
        </span>
      )}
    </>
  );
}

const RISK_CLASS: Record<McpRiskLevel, string> = {
  low: "border-success/30 text-success",
  medium: "border-warning/30 text-warning",
  high: "border-destructive/30 text-destructive",
  critical: "border-destructive/30 bg-destructive/10 text-destructive",
};

export function McpRiskText({ level, score }: { level: McpRiskLevel; score: number }) {
  const t = useTranslations("curation");
  return (
    <Badge variant="outline" className={RISK_CLASS[level]} title={t("riskScore_VMU8", { score })}>
      {t("risk_Wo8j")} {MCP_RISK_LEVEL_LABEL[level]}
    </Badge>
  );
}
