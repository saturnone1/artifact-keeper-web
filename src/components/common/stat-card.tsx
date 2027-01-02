"use client";

import { useTranslations } from "next-intl";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface StatCardProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  description?: ReactNode;
  color?: "default" | "blue" | "green" | "yellow" | "red" | "purple";
  onClick?: () => void;
  /**
   * Where the tile leads (#822). Renders the tile as a real link, so it is
   * focusable and opens with the keyboard; prefer it over `onClick` for
   * navigation.
   */
  href?: string;
  className?: string;
  /** Hover tooltip content. */
  tooltip?: ReactNode;
}

const colorMap = {
  default: "text-primary",
  blue: "text-accent-foreground",
  green: "text-success",
  yellow: "text-warning",
  red: "text-destructive",
  purple: "text-secondary-foreground",
};

const bgColorMap = {
  default: "bg-secondary",
  blue: "bg-accent",
  green: "bg-success/10",
  yellow: "bg-warning/10",
  red: "bg-destructive/10",
  purple: "bg-secondary",
};

export function StatCard({
  icon: Icon,
  label,
  value,
  description,
  color = "default",
  onClick,
  href,
  className,
  tooltip,
}: StatCardProps) {
  const t = useTranslations("common");
  const interactive = !!onClick || !!href;
  const card = (
    <Card
      className={cn(
        "transition-all duration-200",
        interactive && "cursor-pointer hover:border-input hover:shadow-xs",
        className
      )}
      onClick={onClick}
    >
      <CardContent className="flex flex-col items-start gap-2 px-4 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
        <div
          className={cn(
            "flex size-8 sm:size-10 shrink-0 items-center justify-center rounded-lg",
            bgColorMap[color]
          )}
        >
          <Icon className={cn("size-5", colorMap[color])} />
        </div>
        <div className="min-w-0 w-full flex-1">
          <p className="text-sm text-muted-foreground sm:truncate">{label}</p>
          <p className="font-display break-words text-xl sm:text-2xl font-bold tracking-tight tabular-nums">{value}</p>
          {description && (
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {description}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );

  const target = href ? (
    <Link
      href={href}
      aria-label={t("msg_Ro3e", { label, value })}
      className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {card}
    </Link>
  ) : (
    card
  );

  if (!tooltip) return target;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{target}</TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
