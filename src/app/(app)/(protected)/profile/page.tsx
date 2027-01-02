"use client";

import { useTranslations } from "next-intl";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  User,
  Key,
  Shield,
  Lock,
  AlertTriangle,
  Info,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import QRCode from "react-qr-code";

import { profileApi } from "@/lib/api/profile";
import { totpApi } from "@/lib/api/totp";
import type { TotpSetupResponse } from "@/lib/api/totp";
import { apiErrorMessage } from "@/lib/api/fetch";
import { useAuth } from "@/providers/auth-provider";
import {
  toUserMessage,
  isPasswordReuseError,
  PASSWORD_REUSE_MESSAGE,
} from "@/lib/error-utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/components/ui/tabs";
import {
  Alert,
  AlertTitle,
  AlertDescription,
} from "@/components/ui/alert";

import { PageHeader } from "@/components/common/page-header";
import { CopyButton } from "@/components/common/copy-button";
import { PasswordPolicyHint } from "@/components/common/password-policy-hint";

// -- Profile Page --

export default function ProfilePage() {
  const t = useTranslations("profile");
  const { user, refreshUser, changePassword } = useAuth();

  // -- General tab state --
  const [displayName, setDisplayName] = useState(user?.display_name ?? "");

  // An account from an identity provider takes its name from there, so the
  // backend refuses a change. Until the provider is known the field stays open.
  const { data: authProvider } = useQuery({
    queryKey: ["profile", "auth-provider", user?.id],
    queryFn: () => profileApi.getAuthProvider(),
    enabled: !!user,
  });
  const isExternalAccount = !!authProvider && authProvider !== "local";

  // -- Security tab state --
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // -- TOTP 2FA state --
  const [showTotpSetup, setShowTotpSetup] = useState(false);
  const [totpSetupData, setTotpSetupData] = useState<TotpSetupResponse | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [totpBackupCodes, setTotpBackupCodes] = useState<string[] | null>(null);
  const [totpIsLoading, setTotpIsLoading] = useState(false);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [showTotpDisable, setShowTotpDisable] = useState(false);
  const [totpDisablePassword, setTotpDisablePassword] = useState("");
  const [totpDisableCode, setTotpDisableCode] = useState("");

  // -- Mutations --
  const profileMutation = useMutation({
    mutationFn: (data: { display_name: string }) => profileApi.update(data),
    onSuccess: () => {
      refreshUser();
      toast.success(t("profileUpdatedSuccessfully_GDLr"));
    },
    onError: (err: unknown) => {
      toast.error(apiErrorMessage(err) ?? toUserMessage(err, t("failedToUpdateProfile_vI3J")));
    },
  });

  const [passwordError, setPasswordError] = useState<string | null>(null);

  const passwordMutation = useMutation({
    mutationFn: () => changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordError(null);
    },
    onError: (err: unknown) => {
      if (isPasswordReuseError(err)) {
        setPasswordError(PASSWORD_REUSE_MESSAGE);
        toast.error(PASSWORD_REUSE_MESSAGE);
      } else {
        const msg = toUserMessage(err, t("failedToChangePassword_LzL7"));
        setPasswordError(null);
        toast.error(msg);
      }
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("myProfile_m6jT")}
        description={t("manageYourAccountSettings_Oim5")}
      />

      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">
            <User className="size-4" />
            {t("general_kjnu")}
          </TabsTrigger>
          <TabsTrigger value="api-keys">
            <Key className="size-4" />
            {t("apiKeys_4Y8j")}
          </TabsTrigger>
          <TabsTrigger value="access-tokens">
            <Shield className="size-4" />
            {t("accessTokens_vmx2")}
          </TabsTrigger>
          <TabsTrigger value="security">
            <Lock className="size-4" />
            {t("security_8lzh")}
          </TabsTrigger>
        </TabsList>

        {/* -- General Tab -- */}
        <TabsContent value="general" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("profileInformation_U5EL")}</CardTitle>
              <CardDescription>
                {t("updateYourDisplayName_LQat")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-4 max-w-md"
                onSubmit={(e) => {
                  e.preventDefault();
                  profileMutation.mutate({ display_name: displayName });
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="username">{t("username_hMKQ")}</Label>
                  <Input
                    id="username"
                    value={user?.username ?? ""}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("usernameCannotBeChanged_kwK3")}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="display-name">{t("displayName_jWs0")}</Label>
                  <Input
                    id="display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t("yourDisplayName_M6YU")}
                    disabled={isExternalAccount}
                    className={isExternalAccount ? "bg-muted" : undefined}
                  />
                  {isExternalAccount && (
                    <p className="text-xs text-muted-foreground">
                      Your name comes from your identity provider and is updated
                      at the next sign-in.
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">{t("email_hK3V")}</Label>
                  <Input
                    id="email"
                    type="email"
                    value={user?.email ?? ""}
                    disabled
                    className="bg-muted"
                  />
                  <p className="text-xs text-muted-foreground">
                    {isExternalAccount
                      ? "Your email address comes from your identity provider."
                      : "An administrator can change it on the Users page."}
                  </p>
                </div>
                {!isExternalAccount && (
                  <Button type="submit" disabled={profileMutation.isPending}>
                    {profileMutation.isPending ? "Saving..." : "Save Changes"}
                  </Button>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* -- API Keys Tab -- */}
        <TabsContent value="api-keys" className="mt-6 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Key className="size-5" />
                {t("apiKeys_4Y8j")}
              </CardTitle>
              <CardDescription>
                {t("apiKeysAndAccess_hCLE")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href="/access-tokens">
                  <ExternalLink className="size-4" />
                  {t("manageAccessTokens_TvVq")}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* -- Access Tokens Tab -- */}
        <TabsContent value="access-tokens" className="mt-6 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="size-5" />
                {t("accessTokens_vmx2")}
              </CardTitle>
              <CardDescription>
                {t("personalAccessTokensHave_w5jW")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <Link href="/access-tokens">
                  <ExternalLink className="size-4" />
                  {t("manageAccessTokens_TvVq")}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* -- Security Tab -- */}
        <TabsContent value="security" className="mt-6 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("changePassword_SSid")}</CardTitle>
              {!isExternalAccount && (
                <CardDescription>
                  {t("updateYourPasswordMust_gJHD")}
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              {isExternalAccount ? (
                <p className="text-sm text-muted-foreground">
                  Your password is managed by your identity provider.
                </p>
              ) : (
              <form
                className="space-y-4 max-w-md"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newPassword !== confirmPassword) {
                    toast.error(t("passwordsDoNotMatch_1pw7"));
                    return;
                  }
                  if (newPassword.length < 8) {
                    toast.error(t("passwordMustBeAt_Pn1W"));
                    return;
                  }
                  passwordMutation.mutate();
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="current-password">{t("currentPassword_TVln")}</Label>
                  <Input
                    id="current-password"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={t("enterCurrentPassword_FJs5")}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-password">{t("newPassword_SJTL")}</Label>
                  <Input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setPasswordError(null);
                    }}
                    placeholder={t("enterNewPassword_qLEI")}
                    required
                    minLength={8}
                    aria-invalid={!!passwordError}
                    aria-describedby={passwordError ? "new-password-error" : undefined}
                  />
                  <PasswordPolicyHint password={newPassword} />
                  {passwordError && (
                    <p id="new-password-error" className="text-sm text-destructive" role="alert">
                      {passwordError}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">{t("confirmNewPassword_aNzX")}</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t("confirmNewPassword_FA5Y")}
                    required
                  />
                </div>
                <Button type="submit" disabled={passwordMutation.isPending}>
                  {passwordMutation.isPending
                    ? "Changing..."
                    : "Change Password"}
                </Button>
              </form>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="size-5" />
                {t("twoFactorAuthentication_fmD6")}
              </CardTitle>
              <CardDescription>
                {t("addAnExtraLayer_7BiD")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {/* Before the enabled view: refreshUser() sets totp_enabled while
                  these one-time codes are still unread (#1358). */}
              {totpBackupCodes ? (
                <div className="space-y-4">
                  <Alert>
                    <AlertTriangle className="size-4" />
                    <AlertTitle>{t("saveYourBackupCodes_1sdC")}</AlertTitle>
                    <AlertDescription>
                      {t("storeTheseCodesIn_SYjZ")}
                    </AlertDescription>
                  </Alert>
                  <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted p-4">
                    {totpBackupCodes.map((code, i) => (
                      <code key={i} className="text-sm font-mono">{code}</code>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <CopyButton value={totpBackupCodes.join("\n")} />
                    <Button onClick={() => {
                      setTotpBackupCodes(null);
                      setShowTotpSetup(false);
                      setTotpSetupData(null);
                      setTotpVerifyCode("");
                    }}>
                      {t("iVeSavedThese_IdAe")}
                    </Button>
                  </div>
                </div>
              ) : user?.totp_enabled ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Badge variant="default" className="bg-green-600">{t("enabled_3xdK")}</Badge>
                    <span className="text-sm text-muted-foreground">
                      {t("twoFactorAuthenticationIs_qMqb")}
                    </span>
                  </div>
                  {!showTotpDisable ? (
                    <Button variant="destructive" size="sm" onClick={() => setShowTotpDisable(true)}>
                      {t("disableFa_LjXN")}
                    </Button>
                  ) : (
                    <form
                      className="space-y-3 rounded-lg border p-4"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setTotpIsLoading(true);
                        setTotpError(null);
                        try {
                          await totpApi.disable(totpDisablePassword, totpDisableCode);
                          await refreshUser();
                          setShowTotpDisable(false);
                          setTotpDisablePassword("");
                          setTotpDisableCode("");
                          toast.success(t("twoFactorAuthenticationDisable_7f5k"));
                        } catch (err) {
                          setTotpError(toUserMessage(err, t("failedToDisableFa_FynF")));
                        } finally {
                          setTotpIsLoading(false);
                        }
                      }}
                    >
                      <p className="text-sm font-medium">{t("confirmDisableFa_a7vQ")}</p>
                      {totpError && <p className="text-sm text-destructive">{totpError}</p>}
                      {/* Only local accounts have a password to confirm. */}
                      {!isExternalAccount && (
                        <div className="space-y-2">
                          <Label>{t("password_iPJQ")}</Label>
                          <Input
                            type="password"
                            value={totpDisablePassword}
                            onChange={(e) => setTotpDisablePassword(e.target.value)}
                            placeholder={t("yourPassword_JtdF")}
                            required
                          />
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label>{t("totpCode_FXjf")}</Label>
                        <Input
                          value={totpDisableCode}
                          onChange={(e) => setTotpDisableCode(e.target.value)}
                          placeholder={t("digitCode_DFLq")}
                          maxLength={6}
                          required
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button type="submit" variant="destructive" size="sm" disabled={totpIsLoading}>
                          {totpIsLoading ? "Disabling..." : "Confirm Disable"}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => {
                          setShowTotpDisable(false);
                          setTotpError(null);
                        }}>
                          {t("cancel_d9SE")}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              ) : showTotpSetup && totpSetupData ? (
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {t("scanThisQrCode_Fcbc")}
                  </p>
                  <div className="flex justify-center rounded-lg border bg-white p-4">
                    <QRCode value={totpSetupData.qr_code_url} size={200} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">{t("manualEntryKey_7INd")}</Label>
                    <div className="flex items-center gap-2 rounded border bg-muted px-3 py-2">
                      <code className="flex-1 break-all text-xs">{totpSetupData.secret}</code>
                      <CopyButton value={totpSetupData.secret} />
                    </div>
                  </div>
                  <form
                    className="space-y-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setTotpIsLoading(true);
                      setTotpError(null);
                      try {
                        const result = await totpApi.enable(totpVerifyCode);
                        setTotpBackupCodes(result.backup_codes);
                        await refreshUser();
                        toast.success(t("twoFactorAuthenticationEnabled_InKY"));
                      } catch (err) {
                        setTotpError(toUserMessage(err, t("invalidCode_Y7uV")));
                      } finally {
                        setTotpIsLoading(false);
                      }
                    }}
                  >
                    {totpError && <p className="text-sm text-destructive">{totpError}</p>}
                    <div className="space-y-2">
                      <Label>{t("verificationCode_UM3B")}</Label>
                      <Input
                        value={totpVerifyCode}
                        onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder={t("enterDigitCode_TJx4")}
                        className="w-48 font-mono text-lg tracking-widest"
                        maxLength={6}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button type="submit" disabled={totpIsLoading || totpVerifyCode.length < 6}>
                        {totpIsLoading ? "Verifying..." : "Enable 2FA"}
                      </Button>
                      <Button type="button" variant="ghost" onClick={() => {
                        setShowTotpSetup(false);
                        setTotpSetupData(null);
                        setTotpVerifyCode("");
                        setTotpError(null);
                      }}>
                        {t("cancel_d9SE")}
                      </Button>
                    </div>
                  </form>
                </div>
              ) : (
                <Button
                  onClick={async () => {
                    setTotpIsLoading(true);
                    try {
                      const data = await totpApi.setup();
                      setTotpSetupData(data);
                      setShowTotpSetup(true);
                    } catch (err) {
                      toast.error(toUserMessage(err, t("failedToStartFa_g9Z1")));
                    } finally {
                      setTotpIsLoading(false);
                    }
                  }}
                  disabled={totpIsLoading}
                >
                  {totpIsLoading ? "Setting up..." : "Enable Two-Factor Authentication"}
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("sessions_4R43")}</CardTitle>
              <CardDescription>
                {t("manageYourActiveSessions_IfEx")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Alert>
                <Info className="size-4" />
                <AlertTitle>{t("activeSessions_5Y53")}</AlertTitle>
                <AlertDescription>
                  {t("youAreCurrentlyLogged_RuEx")}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

    </div>
  );
}
