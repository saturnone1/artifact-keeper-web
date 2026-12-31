import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type StatusColor = "green" | "yellow" | "red" | "blue" | "purple" | "default";

interface StatusBadgeProps {
  status: string;
  color?: StatusColor;
  className?: string;
}

const colorClasses: Record<StatusColor, string> = {
  green:
    "bg-success/10 text-success border-success/30",
  yellow:
    "bg-warning/10 text-warning border-warning/30",
  red:
    "bg-destructive/10 text-destructive border-destructive/30",
  blue:
    "bg-info/10 text-info border-info/30",
  purple:
    "bg-secondary text-secondary-foreground border-border",
  default:
    "bg-secondary text-secondary-foreground border-border",
};

/**
 * Derive a color from a health/status string automatically.
 */
function autoColor(status: string): StatusColor {
  const s = status.toLowerCase();
  if (s === "healthy" || s === "ok" || s === "up" || s === "active") return "green";
  if (s === "degraded" || s === "warning") return "yellow";
  if (s === "unhealthy" || s === "down" || s === "error") return "red";
  return "default";
}

export function StatusBadge({ status, color, className }: StatusBadgeProps) {
  const resolvedColor = color ?? autoColor(status);

  return (
    <Badge
      variant="outline"
      className={cn(
        "border font-medium capitalize",
        colorClasses[resolvedColor],
        className
      )}
    >
      {status}
    </Badge>
  );
}
