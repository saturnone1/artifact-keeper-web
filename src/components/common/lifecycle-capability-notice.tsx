"use client";

import { useTranslations } from "next-intl";

import { toUserMessage } from "@/lib/error-utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface LifecycleCapabilityNoticeProps {
  pending: boolean;
  error: unknown;
  onRetry: () => void;
}

export function LifecycleCapabilityNotice({
  pending, error, onRetry,
}: LifecycleCapabilityNoticeProps) {
  const t = useTranslations("common");
  if (pending) {
    return <p role="status" className="text-sm text-muted-foreground">{t("checkingCleanupPolicyAssignmen_vLvo")}</p>;
  }
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertTitle>{t("cleanupPolicyAssignmentUnavail_ptl4")}</AlertTitle>
      <AlertDescription>
        <p>{toUserMessage(error, t("unableToVerifyBackend_0c6G"))}</p>
        <p>{t("creationAndAssignmentChanges_oSDP")}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>{t("retrySupportCheck_p8wF")}</Button>
      </AlertDescription>
    </Alert>
  );
}
