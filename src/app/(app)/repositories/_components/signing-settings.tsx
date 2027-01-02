"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSignature, Info, Loader2, ShieldAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import signingApi from "@/lib/api/signing";
import { mutationErrorToast } from "@/lib/error-utils";
import { ListError } from "@/components/common/list-error";
import {
  filterSelectableKeys,
  keyTypeMatchesFormat,
  metadataLabel,
  requiredKeyType,
  signingFormatDescription,
  supportsRepositorySigning,
} from "@/lib/signing-formats";
import type { Repository } from "@/types";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { CopyButton } from "@/components/common/copy-button";

const NONE_KEY = "__none__";

interface SigningDraft {
  keyId: string;
  signMetadata: boolean;
  signPackages: boolean;
  requireSignatures: boolean;
}

interface SigningSettingsProps {
  repository: Repository;
}

export function SigningSettings({ repository }: SigningSettingsProps) {
  const t = useTranslations("repositories");
  const queryClient = useQueryClient();
  const signable = supportsRepositorySigning(repository.format, repository.repo_type);
  const requiredType = requiredKeyType(repository.format);
  const metaLabel = metadataLabel(repository.format);

  const { data: config, isLoading: configLoading, error: configError, refetch: refetchConfig } = useQuery({
    queryKey: ["signing-config", repository.id],
    queryFn: () => signingApi.getRepoConfig(repository.id),
    enabled: signable,
  });

  const { data: allKeys, isLoading: keysLoading } = useQuery({
    queryKey: ["signing-keys"],
    queryFn: () => signingApi.listKeys(),
    enabled: signable,
  });

  const selectableKeys = useMemo(
    () => filterSelectableKeys(allKeys ?? [], repository.id),
    [allKeys, repository.id],
  );

  // Unsaved edits. `null` means "showing the stored config". The first edit
  // copies all four stored values into the draft, so changing one control
  // never resets the others (and saving never drops the key binding).
  const [draft, setDraft] = useState<SigningDraft | null>(null);
  const stored: SigningDraft = {
    keyId: config?.signing_key_id ?? NONE_KEY,
    signMetadata: config?.sign_metadata ?? false,
    signPackages: config?.sign_packages ?? false,
    requireSignatures: config?.require_signatures ?? false,
  };
  const current = draft ?? stored;
  const dirty = draft !== null;
  const edit = (patch: Partial<SigningDraft>) =>
    setDraft((prev) => ({ ...(prev ?? stored), ...patch }));

  const effectiveKeyId = current.keyId;
  const effectiveSignMetadata = current.signMetadata;
  const effectiveSignPackages = current.signPackages;
  const effectiveRequireSignatures = current.requireSignatures;

  const selectedKey =
    effectiveKeyId === NONE_KEY
      ? null
      : (selectableKeys.find((k) => k.id === effectiveKeyId) ?? config?.key ?? null);

  const keyTypeMismatch =
    !!selectedKey && !keyTypeMatchesFormat(selectedKey.key_type, repository.format);

  const saveMutation = useMutation({
    mutationFn: () =>
      signingApi.updateRepoConfig(repository.id, {
        signing_key_id: effectiveKeyId === NONE_KEY ? null : effectiveKeyId,
        sign_metadata: effectiveSignMetadata,
        sign_packages: effectiveSignPackages,
        require_signatures: effectiveRequireSignatures,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["signing-config", repository.id] });
      setDraft(null);
      toast.success(t("repositorySigningConfiguration_G9Vs"));
    },
    onError: mutationErrorToast(t("failedToSaveRepository_jvHG")),
  });

  const createKeyMutation = useMutation({
    mutationFn: () =>
      signingApi.createKey({
        name: `${repository.key}-signing`,
        key_type: requiredType,
        repository_id: repository.id,
        // UID only matters for GPG keys (Debian/RPM); it is embedded in the
        // OpenPGP public key clients import.
        ...(requiredType === "gpg"
          ? {
              uid_name: `${repository.name} signing`,
              uid_email: `${repository.key}@artifact-keeper.local`,
            }
          : {}),
      }),
    onSuccess: async (key) => {
      await queryClient.invalidateQueries({ queryKey: ["signing-keys"] });
      edit({ keyId: key.id, signMetadata: true });
      toast.success(t("createdSigningKey_yDvO", { name: key.name }), {
        description: t("saveTheConfigurationBelow_QnBj"),
      });
    },
    onError: mutationErrorToast(t("failedToCreateRepository_jd42")),
  });

  if (!signable) {
    return (
      <section aria-labelledby="settings-signing-heading">
        <div className="flex items-center gap-2 mb-2">
          <FileSignature className="size-4 text-muted-foreground" />
          <h3 id="settings-signing-heading" className="text-base font-semibold">
            {t("repositorySigning_z9cU")}
          </h3>
        </div>
        <Alert>
          <Info className="size-4" />
          <AlertDescription>
            Cryptographic signing is available only for Debian, RPM, Alpine, and Conda
            repositories of type local, staging, or virtual. This repository (
            {`${repository.format}, ${repository.repo_type}`}) is not eligible.
          </AlertDescription>
        </Alert>
      </section>
    );
  }

  const loading = configLoading || keysLoading;

  return (
    <section aria-labelledby="settings-signing-heading">
      <div className="mb-4">
        <div className="flex items-center gap-2">
          <FileSignature className="size-4 text-muted-foreground" />
          <h3 id="settings-signing-heading" className="text-base font-semibold">
            {t("repositorySigning_z9cU")}
          </h3>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          {signingFormatDescription(repository.format)} This format requires a{" "}
          <span className="font-medium uppercase">{requiredType}</span> key.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : configError && !config ? (
        // Without the stored settings, a save would overwrite them with "no key".
        <ListError
          className="rounded-md border"
          title="Couldn't load the signing settings"
          error={configError}
          onRetry={refetchConfig}
        />
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="repo-signing-key">{t("signingKey_apkn")}</Label>
            <Select
              value={effectiveKeyId}
              onValueChange={(value) => {
                edit({ keyId: value });
              }}
            >
              <SelectTrigger id="repo-signing-key">
                <SelectValue placeholder={t("selectASigningKey_0OJi")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_KEY}>{t("noSigningKey_5ss2")}</SelectItem>
                {selectableKeys.map((key) => {
                  const compatible = keyTypeMatchesFormat(key.key_type, repository.format);
                  return (
                    <SelectItem key={key.id} value={key.id}>
                      {key.name}
                      {key.repository_id ? " (repo-scoped)" : " (global)"}
                      {" · "}
                      {key.key_type.toUpperCase()}
                      {!compatible ? " — incompatible" : ""}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Choose a global key shared across repositories or a key scoped to this repository.
              Manage keys on the{" "}
              <Link href="/signing" className="underline underline-offset-2">
                Signing
              </Link>{" "}
              page.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={createKeyMutation.isPending}
              onClick={() => createKeyMutation.mutate()}
            >
              {createKeyMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileSignature className="size-4" />
              )}
              {t("create_bhV8")} {requiredType.toUpperCase()} {t("keyForThisRepository_Y5OV")}
            </Button>
            <Button type="button" variant="ghost" size="sm" asChild>
              <Link href="/signing">
                <ExternalLink className="size-4" />
                {t("openSigningKeys_nWhT")}
              </Link>
            </Button>
          </div>

          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="repo-sign-metadata">{t("signMetadata_s4t1")}</Label>
                <p className="text-xs text-muted-foreground">
                  {t("signWithTheSelected_Re38", { metaLabel })}
                </p>
              </div>
              <Switch
                id="repo-sign-metadata"
                checked={effectiveSignMetadata}
                disabled={effectiveKeyId === NONE_KEY || keyTypeMismatch}
                onCheckedChange={(checked) => {
                  edit({ signMetadata: checked });
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="repo-sign-packages">{t("verifyPackageSignatures_1eUB")}</Label>
                <p className="text-xs text-muted-foreground">
                  {t("validateDetachedSignaturesOn_ag6z")}
                </p>
              </div>
              <Switch
                id="repo-sign-packages"
                checked={effectiveSignPackages}
                disabled={effectiveKeyId === NONE_KEY}
                onCheckedChange={(checked) => {
                  edit({ signPackages: checked });
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label htmlFor="repo-require-signatures">{t("requireSignaturesOnUpload_HWJ9")}</Label>
                <p className="text-xs text-muted-foreground">
                  {t("rejectUploadsThatAre_sMAj")}
                </p>
              </div>
              <Switch
                id="repo-require-signatures"
                checked={effectiveRequireSignatures}
                disabled={effectiveKeyId === NONE_KEY || !effectiveSignPackages}
                onCheckedChange={(checked) => {
                  edit({ requireSignatures: checked });
                }}
              />
            </div>
          </div>

          {keyTypeMismatch && selectedKey && (
            <Alert variant="destructive">
              <ShieldAlert className="size-4" />
              <AlertTitle>{t("incompatibleKeyType_DL9o")}</AlertTitle>
              <AlertDescription>
                {repository.format.toUpperCase()} repositories require a{" "}
                <span className="font-medium uppercase">{requiredType}</span> key, but{" "}
                <span className="font-medium">{selectedKey.name}</span> is a{" "}
                <span className="uppercase">{selectedKey.key_type}</span> key. Signatures produced
                with this key cannot be verified by clients. Select or create a {requiredType.toUpperCase()}{" "}
                key instead.
              </AlertDescription>
            </Alert>
          )}

          {selectedKey && (
            <div className="rounded-md border p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{t("selectedKeyDetails_6EwY")}</p>
                <Badge variant="outline" className="uppercase text-xs">
                  {selectedKey.key_type}
                </Badge>
              </div>
              <p className="font-mono text-xs text-muted-foreground break-all">
                {selectedKey.fingerprint ?? selectedKey.key_id ?? selectedKey.algorithm}
              </p>
              {(selectedKey.uid_name || selectedKey.uid_email) && (
                <p className="text-xs text-muted-foreground">
                  {t("gpgUid_Lh15")}{" "}
                  <span className="text-foreground">
                    {selectedKey.uid_name}
                    {selectedKey.uid_email ? ` <${selectedKey.uid_email}>` : ""}
                  </span>
                </p>
              )}
              <div className="relative">
                <pre className="max-h-32 overflow-auto rounded-md bg-muted p-2 font-mono text-[11px]">
                  {selectedKey.public_key_pem}
                </pre>
                <div className="absolute right-2 top-2">
                  <CopyButton value={selectedKey.public_key_pem} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("distributeThisPublicKey_wlVN")}
              </p>
            </div>
          )}

          <div className="flex justify-end">
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={
                saveMutation.isPending ||
                !dirty ||
                (effectiveSignMetadata && effectiveKeyId === NONE_KEY) ||
                (effectiveSignMetadata && keyTypeMismatch)
              }
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t("saving_rn6I")}
                </>
              ) : (
                "Save Signing Configuration"
              )}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
