"use client";

import { useTranslations } from "next-intl";

import { Eye } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatBytes } from "@/lib/utils";
import type { PolicyExecutionResult } from "@/types/lifecycle";

export interface PreviewResultAlertProps {
  result: PolicyExecutionResult;
}

/**
 * The outcome of a policy dry run.
 *
 * The size figure comes from `bytes_matched` (backend 1.10.0,
 * artifact-keeper#2024), not `bytes_freed`: a dry run frees nothing, so
 * `bytes_freed` is legitimately 0 and the panel used to report every preview
 * as "free 0 B" — which reads as "there is nothing to clean up". A backend
 * without the field reports the artifact count alone rather than a made-up 0.
 */
export function PreviewResultAlert({ result }: PreviewResultAlertProps) {
  const t = useTranslations("lifecycle");
  const { artifacts_matched: matched, bytes_matched: bytes } = result;

  return (
    <Alert>
      <Eye className="size-4" />
      <AlertTitle>{t("preview_feVa", { policy_name: result.policy_name })}</AlertTitle>
      <AlertDescription>
        Would delete {matched} {matched === 1 ? "artifact" : "artifacts"}
        {bytes !== null && <> and reclaim {formatBytes(bytes)}</>}. Nothing has
        been deleted.
        {result.errors.length > 0 && (
          <span className="text-destructive">
            {" "}
            {t("errorS_nfPf", { length: result.errors.length })}
          </span>
        )}
      </AlertDescription>
    </Alert>
  );
}
