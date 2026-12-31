import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type AuthProvider = "local" | "ldap" | "oidc" | "saml";

interface AuthSourceBadgeProps {
  provider?: string;
  className?: string;
}

const providerConfig: Record<AuthProvider, string> = {
  local: "Local",
  ldap: "LDAP",
  oidc: "OIDC",
  saml: "SAML",
};

function isKnownProvider(value: string): value is AuthProvider {
  return value in providerConfig;
}

/**
 * Returns the display label for an auth provider value.
 * Known providers get their canonical label; unknown values are
 * capitalized as-is.
 */
export function getAuthProviderLabel(provider?: string): string {
  if (!provider) return "Local";
  const normalized = provider.toLowerCase();
  if (isKnownProvider(normalized)) {
    return providerConfig[normalized];
  }
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

export function AuthSourceBadge({ provider, className }: AuthSourceBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn("border-border bg-secondary text-secondary-foreground", className)}
      data-testid="auth-source-badge"
    >
      {getAuthProviderLabel(provider)}
    </Badge>
  );
}
