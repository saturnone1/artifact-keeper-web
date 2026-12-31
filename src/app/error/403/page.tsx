"use client";

import { useTranslations } from "next-intl";

import { useDocumentTitle } from "@/hooks/use-document-title";

import { ErrorPage } from "@/components/common/error-page";
import { ShieldX, ArrowLeft } from "lucide-react";

export default function ForbiddenPage() {
  const t = useTranslations("misc");
  useDocumentTitle("Access Denied");
  return (
    <ErrorPage
      icon={ShieldX}
      iconContainerClassName="bg-destructive/10"
      iconClassName="text-destructive"
      code="403"
      title={t("accessDenied_Fke5")}
      description={t("youDonTHave_P24E")}
      actionLabel={t("goBack_8D4t")}
      actionIcon={ArrowLeft}
      onAction={() => {
        if (typeof window !== "undefined") window.history.back();
      }}
    />
  );
}
