import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Shared severity → badge-class map for finding severities.
 *
 * Several surfaces (scan detail, artifact scans, security tab, SBOM tab)
 * still carry their own copies of this map; this is the single source going
 * forward, based on the most complete existing copy (scan detail: it has
 * `info` and border classes). Migrating the existing call sites is a
 * separate change.
 *
 * Unknown severities intentionally have no entry: callers fall back to the
 * neutral `bg-secondary` style so a value the web doesn't model renders
 * readably rather than as a false "info".
 */
export const SEVERITY_BADGE_CLASSES: Record<string, string> = {
  critical:
    "bg-destructive/10 text-destructive border-destructive/30",
  high: "bg-chart-2/10 text-chart-2 border-chart-2/30",
  medium:
    "bg-warning/10 text-warning border-warning/30",
  low: "bg-info/10 text-info border-info/30",
  info: "bg-secondary text-secondary-foreground border-border",
};

const NEUTRAL_SEVERITY_CLASS = "bg-secondary text-secondary-foreground border-border";

/** Rank for sorting / max-severity; lower is more severe. Unknown → after `info`. */
export const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

/** Badge classes for a severity string; neutral for unrecognized values. */
export function severityBadgeClass(severity: string): string {
  return SEVERITY_BADGE_CLASSES[severity.toLowerCase()] ?? NEUTRAL_SEVERITY_CLASS;
}

/** Sort rank for a severity string; unknown values sort after every known one. */
export function severityRank(severity: string): number {
  return SEVERITY_ORDER[severity.toLowerCase()] ?? Number.MAX_SAFE_INTEGER;
}

/**
 * The most severe value in a list, or `null` for an empty list. Unknown
 * severities never win over known ones, so a backend-only level can't
 * silently outrank `critical` (or hide behind it).
 */
export function maxSeverity(severities: readonly string[]): string | null {
  let best: string | null = null;
  for (const s of severities) {
    if (best === null || severityRank(s) < severityRank(best)) best = s;
  }
  return best;
}

interface SeverityBadgeProps {
  /** Raw severity string from the API; rendered verbatim (uppercased by CSS). */
  severity: string;
  className?: string;
}

export function SeverityBadge({ severity, className }: SeverityBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn("border text-xs uppercase", severityBadgeClass(severity), className)}
      data-testid="severity-badge"
      data-severity={severity}
    >
      {severity}
    </Badge>
  );
}
