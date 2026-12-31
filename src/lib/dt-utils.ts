import type { DtProjectMetrics } from "@/types/dependency-track";

export interface AggregatedPoint {
  date: string; // formatted label e.g. "Jan 15"
  dateMs: number; // epoch ms for sorting
  critical: number;
  high: number;
  medium: number;
  low: number;
}

/**
 * Aggregate per-project metric histories into a single time series,
 * grouping by day and summing severity counts across all projects.
 */
export function aggregateHistories(
  histories:
    | Map<string, DtProjectMetrics[]>
    | Record<string, DtProjectMetrics[]>
): AggregatedPoint[] {
  const entries =
    histories instanceof Map
      ? Array.from(histories.entries())
      : Object.entries(histories);

  // Bucket by start-of-day (midnight UTC)
  const buckets = new Map<
    number,
    { critical: number; high: number; medium: number; low: number }
  >();

  for (const [, metrics] of entries) {
    for (const m of metrics) {
      if (m.lastOccurrence == null) continue;
      // Normalize to start of day (UTC)
      const d = new Date(m.lastOccurrence);
      const dayMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

      const existing = buckets.get(dayMs);
      if (existing) {
        existing.critical += m.critical;
        existing.high += m.high;
        existing.medium += m.medium;
        existing.low += m.low;
      } else {
        buckets.set(dayMs, {
          critical: m.critical,
          high: m.high,
          medium: m.medium,
          low: m.low,
        });
      }
    }
  }

  // Sort by date ascending and format labels
  const sorted = Array.from(buckets.entries()).sort((a, b) => a[0] - b[0]);

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];

  return sorted.map(([dayMs, counts]) => {
    const d = new Date(dayMs);
    const label = `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
    return {
      date: label,
      dateMs: dayMs,
      ...counts,
    };
  });
}

export function riskScoreColor(score: number): string {
  if (score >= 70) return "text-destructive";
  if (score >= 40) return "text-chart-2";
  if (score >= 10) return "text-warning";
  return "text-success";
}

export function riskScoreBgColor(score: number): string {
  if (score >= 70) return "bg-destructive";
  if (score >= 40) return "bg-chart-2";
  if (score >= 10) return "bg-warning";
  return "bg-success";
}

export const SEVERITY_COLORS = {
  critical: { text: "text-destructive", bg: "bg-destructive", color: "var(--chart-1)" },
  high: { text: "text-chart-2", bg: "bg-chart-2", color: "var(--chart-2)" },
  medium: { text: "text-warning", bg: "bg-warning", color: "var(--chart-3)" },
  low: { text: "text-info", bg: "bg-info", color: "var(--chart-4)" },
};
