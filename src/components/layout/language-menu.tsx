"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Check, Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LOCALES, LOCALE_COOKIE, LOCALE_LABELS, isLocale } from "@/i18n/config";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

function storeLocale(locale: string) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
}

/**
 * FORK-ONLY (not in upstream artifact-keeper-web): header language picker for
 * the owner fork's Korean translation. Stores the choice in the NEXT_LOCALE
 * cookie. Drop this file, its two call sites and src/i18n/ to return to upstream.
 */
export function LanguageMenu({ className }: { className?: string } = {}) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations("common");

  function change(next: string) {
    if (!isLocale(next) || next === locale) return;
    storeLocale(next);
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className={className}
          variant="ghost"
          size="icon"
          aria-label={t("changeLanguage")}
          title="Language (fork-only patch, not in upstream)"
          data-fork-patch="language-menu"
        >
          <Languages className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {LOCALES.map((l) => (
          <DropdownMenuItem key={l} lang={l} onSelect={() => change(l)}>
            <Check className={`size-4 ${l === locale ? "" : "invisible"}`} />
            {LOCALE_LABELS[l]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
