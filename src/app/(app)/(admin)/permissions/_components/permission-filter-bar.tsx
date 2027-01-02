"use client";

import { useTranslations } from "next-intl";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ACTIONS,
  PRINCIPAL_TYPES,
  TARGET_TYPES,
  hasActiveFilters,
  type PermissionFilters,
} from "@/lib/permission-filters";

const ANY = "__any__";

const PRINCIPAL_LABELS: Record<(typeof PRINCIPAL_TYPES)[number], string> = {
  user: "User",
  group: "Group",
  service_account: "Service account",
  anonymous: "Anonymous",
};

interface PermissionFilterBarProps {
  filters: PermissionFilters;
  onChange: (filters: PermissionFilters) => void;
  shown: number;
  total: number;
}

export function PermissionFilterBar({ filters, onChange, shown, total }: PermissionFilterBarProps) {
  const tk = useTranslations("permissions");
  const set = <K extends keyof PermissionFilters>(key: K, value: PermissionFilters[K]) =>
    onChange({ ...filters, [key]: value });
  const active = hasActiveFilters(filters);

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label={tk("filterPermissions_WZKI")}>
      <Select
        value={filters.principalType || ANY}
        onValueChange={(v) => set("principalType", v === ANY ? "" : (v as PermissionFilters["principalType"]))}
      >
        <SelectTrigger className="h-8 w-40" aria-label={tk("principalType_NZzw")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{tk("anyPrincipalType_5Hf4")}</SelectItem>
          {PRINCIPAL_TYPES.map((t) => (
            <SelectItem key={t} value={t}>
              {PRINCIPAL_LABELS[t]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        className="h-8 w-48"
        placeholder={tk("principalName_EFcZ")}
        aria-label={tk("searchPrincipal_YPhI")}
        value={filters.principal}
        onChange={(e) => set("principal", e.target.value)}
      />
      <Select
        value={filters.targetType || ANY}
        onValueChange={(v) => set("targetType", v === ANY ? "" : (v as PermissionFilters["targetType"]))}
      >
        <SelectTrigger className="h-8 w-36" aria-label={tk("targetType_pFAV")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{tk("anyTargetType_8aH0")}</SelectItem>
          {TARGET_TYPES.map((t) => (
            <SelectItem key={t} value={t} className="capitalize">
              {t}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        className="h-8 w-48"
        placeholder={tk("targetName_1cmx")}
        aria-label={tk("searchTarget_QcnS")}
        value={filters.target}
        onChange={(e) => set("target", e.target.value)}
      />
      <Select
        value={filters.action || ANY}
        onValueChange={(v) => set("action", v === ANY ? "" : (v as PermissionFilters["action"]))}
      >
        <SelectTrigger className="h-8 w-32" aria-label={tk("action_l8ia")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{tk("anyAction_4QgC")}</SelectItem>
          {ACTIONS.map((a) => (
            <SelectItem key={a} value={a} className="capitalize">
              {a}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {active && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              onChange({ principalType: "", principal: "", targetType: "", target: "", action: "" })
            }
          >
            <X className="size-4" />
            {tk("clearFilters_QSIm")}
          </Button>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {tk("of_YqTM", { shown, total })}
          </span>
        </>
      )}
    </div>
  );
}
