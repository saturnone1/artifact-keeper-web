"use client";

import { useTranslations } from "next-intl";

import { useState, useEffect } from "react";

export function DemoBanner() {
  const t = useTranslations("layoutMisc");
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    fetch("/health")
      .then((res) => res.json())
      .then((data) => setDemoMode(data.demo_mode === true))
      .catch(() => {});
  }, []);

  if (!demoMode) return null;

  return (
    <div className="sticky top-0 z-50 border-b border-warning/30 bg-warning/10 px-4 py-2 text-center text-sm text-warning">
      {t("thisIsARead_lyIy")}{" "}
      <a
        href="https://artifactkeeper.com"
        className="font-semibold underline underline-offset-2"
      >
        {t("deployYourOwnInstance_XGTa")}
      </a>
    </div>
  );
}
