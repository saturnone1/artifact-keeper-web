import type {
  CiOidcProviderResponse,
  CreateCiOidcProviderRequest,
  UpdateCiOidcProviderRequest,
  CiOidcToggleRequest,
  CreateCiOidcMappingRequest,
  UpdateCiOidcMappingRequest,
} from "@artifact-keeper/sdk";

/**
 * `key_source` and `token_ttl_secs` are required on the SDK type but absent
 * from a backend that predates them, so they stay optional here.
 */
export type CiOidcProvider = Omit<
  CiOidcProviderResponse,
  "key_source" | "token_ttl_secs"
> &
  Partial<Pick<CiOidcProviderResponse, "key_source" | "token_ttl_secs">>;
export type CiOidcProviderType = "gitlab" | "github" | "generic";
export type ClaimFilters = Record<string, string | string[]>;

export interface CiOidcIdentityMapping {
  id: string;
  provider_id: string;
  name: string;
  priority: number;
  claim_filters: ClaimFilters;
  allowed_repo_ids: string[] | null;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export type {
  CreateCiOidcProviderRequest,
  UpdateCiOidcProviderRequest,
  CiOidcToggleRequest,
  CreateCiOidcMappingRequest,
  UpdateCiOidcMappingRequest,
};