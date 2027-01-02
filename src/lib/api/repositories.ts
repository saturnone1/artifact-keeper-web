import '@/lib/sdk-client';
import { client } from '@artifact-keeper/sdk/client';
import {
  listRepositories,
  getRepository,
  createRepository,
  updateRepository,
  deleteRepository,
  listVirtualMembers,
  addVirtualMember,
  removeVirtualMember,
  updateVirtualMembers,
  getCacheTtl,
  setCacheTtl,
} from '@artifact-keeper/sdk';
import type {
  RepositoryResponse,
  RepositoryListResponse,
  CreateRepositoryRequest as SdkCreateRepositoryRequest,
  UpdateRepositoryRequest as SdkUpdateRepositoryRequest,
  VirtualMemberResponse,
  VirtualMembersListResponse,
  CacheTtlResponse,
} from '@artifact-keeper/sdk';
import { apiFetch, assertData, narrowEnum } from '@/lib/api/fetch';
import { mcpSettingsBody, readMcpSettings } from '@/lib/api/mcp-settings';
import { narrowStorageBackend } from '@/lib/storage-backend';
import type {
  Repository,
  CreateRepositoryRequest,
  PaginatedResponse,
  VirtualRepoMember,
  VirtualMembersResponse,
  RepositoryFormat,
  RepositoryType,
  RepositoryVisibility,
} from '@/types';
import { unwrap } from '@/lib/sdk-utils';
import { parseRepositoryDeleteJob, type RepositoryDeleteJob } from '@/lib/api/repository-deletions';
import { backendAtLeast, PROXY_AGE_POLICY_MIN } from '@/lib/backend-version';
import type { RpmRepodataCapabilities } from '@/lib/rpm-repodata';
import { parseUpstreamMode, type UpstreamMode, type UpstreamModeInfo } from '@/lib/upstream-mode';

const REPODATA_UPGRADE_MESSAGE =
  'This backend does not confirm RPM Repodata Depth support. Upgrade the backend before changing Repodata Depth.';

// Backend 1.11.0+ (artifact-keeper#4230). Called through the configured SDK
// transport so cookie auth, CSRF, token refresh and remote-instance routing
// apply; the answer is validated by hand because older backends lack the route.
async function requireRepodataSupport(): Promise<RpmRepodataCapabilities> {
  const result = await client.get<{ 200: unknown }>({
    url: '/api/v1/repositories/_/capabilities',
  });
  if (!result.response?.ok) {
    const status = result.response?.status;
    if (status === 404 || status === 400) throw new Error(REPODATA_UPGRADE_MESSAGE);
    if (status === 401 || status === 403) {
      throw new Error(`Not permitted to check RPM Repodata Depth support (HTTP ${status}). Check your session and permissions.`);
    }
    // Never surface the body: behind a proxy a 502 is an HTML page.
    throw new Error(`Cannot verify RPM Repodata Depth support (HTTP ${status ?? 'unknown'}).`);
  }
  if (result.error) throw result.error;
  const data = result.data;
  const capability = data !== null && typeof data === 'object' && 'rpm_repodata_depth' in data
    ? data.rpm_repodata_depth
    : undefined;
  if (
    capability === null || typeof capability !== 'object' ||
    !('supported' in capability) || capability.supported !== true ||
    !('min' in capability) || capability.min !== 0 ||
    !('max' in capability) || typeof capability.max !== 'number' ||
    !Number.isSafeInteger(capability.max) || capability.max < 1 ||
    !('default' in capability) || capability.default !== 0
  ) {
    throw new Error(REPODATA_UPGRADE_MESSAGE);
  }
  return { supported: true, min: 0, max: capability.max, default: 0 };
}

async function validateRepodataWrite(depth: number | undefined): Promise<void> {
  if (depth === undefined) return;
  const capability = await requireRepodataSupport();
  if (!Number.isSafeInteger(depth) || depth < capability.min || depth > capability.max) {
    throw new Error(`Repodata Depth must be a whole number from ${capability.min} to ${capability.max}.`);
  }
}

function readRepodataFields(sdk: RepositoryResponse): Pick<Repository, 'repodata_depth' | 'repodata_depth_editable'> {
  if (!('repodata_depth' in sdk) && !('repodata_depth_editable' in sdk)) {
    return { repodata_depth: 0, repodata_depth_editable: false };
  }
  if (
    !('repodata_depth' in sdk) || typeof sdk.repodata_depth !== 'number' ||
    !Number.isSafeInteger(sdk.repodata_depth) || sdk.repodata_depth < 0 ||
    !('repodata_depth_editable' in sdk) || typeof sdk.repodata_depth_editable !== 'boolean'
  ) {
    throw new Error('Invalid repository Repodata Depth response. Refresh to verify the stored settings.');
  }
  return {
    repodata_depth: sdk.repodata_depth,
    repodata_depth_editable: sdk.repodata_depth_editable,
  };
}

function verifyRepodataWrite(sdk: RepositoryResponse, requested: number | undefined): void {
  if (requested !== undefined && (!('repodata_depth' in sdk) || sdk.repodata_depth !== requested)) {
    throw new Error('The backend did not confirm the requested Repodata Depth. The repository may have been saved; refresh and verify before retrying.');
  }
}

export interface ListRepositoriesParams {
  page?: number;
  per_page?: number;
  format?: string;
  repo_type?: string;
  /** Server-side name/key search filter. */
  q?: string;
}

export interface ReorderMemberInput {
  member_key: string;
  priority: number;
}

/**
 * Non-secret provider settings for the dynamic AWS upstream auth types
 * (`aws_ecr` / `aws_codeartifact`, backend 1.10.0, artifact-keeper#1559).
 *
 * Deliberately carries no credential: the token is minted per request from the
 * server's own AWS identity (IRSA / EKS Pod Identity / instance profile /
 * `AWS_*` environment keys), and is never returned on a read.
 */
export interface AwsUpstreamAuthConfig {
  /** AWS region of the registry or domain, e.g. `us-east-1`. Required. */
  region: string;
  /** ECR only: 12-digit registry (account) id, used to pin the upstream host. */
  registry_id?: string;
  /** CodeArtifact only: domain name. Required for `aws_codeartifact`. */
  domain?: string;
  /** CodeArtifact only: 12-digit account id owning the domain. */
  domain_owner?: string;
  /** CodeArtifact only: requested token lifetime (0, or 900..=43200 seconds). */
  duration_seconds?: number;
}

export interface UpstreamAuthPayload {
  auth_type: string;
  username?: string;
  password?: string;
  /**
   * Required for `aws_ecr` / `aws_codeartifact`, ignored otherwise. Not
   * accepted on the repository-create body — the AWS types can only be set
   * through this endpoint.
   */
  aws?: AwsUpstreamAuthConfig;
}

/**
 * A single routing rule for path rewriting on remote/proxy repositories.
 * Mirrors the backend `RoutingRule` struct: a regex `path_pattern` matched
 * against the request path and a `rewrite_to` template that may reference
 * capture groups with `$1`, `$2`, and so on.
 */
export interface RoutingRule {
  path_pattern: string;
  rewrite_to: string;
}

export interface RoutingRulesResponse {
  repository_key: string;
  rules: RoutingRule[];
}

/** The release repo linked to a staging repo (#260). */
export interface ReleaseTargetInfo {
  linked: boolean;
  release_repository_key: string | null;
  release_repository_id: string | null;
}

/**
 * Package age policy for a repository (issue #265, backend
 * artifact-keeper/artifact-keeper#709).
 *
 * When enabled, freshly published artifacts pulled through a remote repository
 * are held in quarantine for `duration_minutes` after their release. This gives
 * a window for a compromised upstream release to be flagged before it can be
 * served, mitigating supply-chain attacks (e.g. the Trivy incident).
 *
 * Stored server-side in `repository_config` under `quarantine_enabled` and
 * `quarantine_duration_minutes`. These fields are written via the repository
 * update endpoint but are not part of the SDK-generated `UpdateRepositoryRequest`
 * yet, so this module sends them through `apiFetch` directly.
 */
export interface AgePolicyPayload {
  enabled: boolean;
  /** Omit to leave the stored duration unchanged. */
  duration_minutes?: number;
}

/**
 * Whether the package age policy can be *enabled* on a repository of this
 * type, against a backend reporting `backendVersion` (from `/health`).
 *
 * - Backend 1.10.0 (artifact-keeper#3647) rejects `quarantine_enabled: true`
 *   on `remote` and `virtual` repositories with a 400: proxied content had no
 *   quarantine identity, so a hold had no release path. Only the hosted types
 *   (`local` / `staging`) qualify.
 * - Backend 1.11.0 (artifact-keeper#4264) accepts it on `remote` too: proxied
 *   content carries a releasable, release-date-aware hold. `virtual` is still
 *   refused with a 400 — it caches nothing itself, so the policy belongs on
 *   its member remote repositories.
 *
 * An unknown version is treated as the older backend. Disabling is still
 * accepted on every type, which is the escape hatch for rows written before
 * the gate existed — so callers must gate the enable path on this, not the
 * whole panel.
 */
export function supportsAgePolicy(
  repoType: RepositoryType,
  backendVersion?: string | null
): boolean {
  if (repoType === 'local' || repoType === 'staging') return true;
  return repoType === 'remote' && backendAtLeast(backendVersion, PROXY_AGE_POLICY_MIN);
}

const REPO_TYPES = new Set<RepositoryType>(['local', 'remote', 'virtual', 'staging']);

const REPO_VISIBILITIES = new Set<RepositoryVisibility>(['public', 'internal', 'private']);

/**
 * Narrow a backend `visibility` value, keeping "absent" distinct from any
 * concrete state.
 *
 * `narrowEnum` cannot be used here because it must fall back to a value, and
 * every candidate fallback is wrong: `private` would hide a public repository,
 * `public` would widen a private one. `undefined` is the honest answer for a
 * backend that predates artifact-keeper#3813, and it routes the caller through
 * `resolveVisibility`'s documented `is_public` fallback. An unrecognised
 * string is treated the same way rather than trusted.
 */
function narrowVisibility(value: string | null | undefined): RepositoryVisibility | undefined {
  if (value == null) return undefined;
  if (REPO_VISIBILITIES.has(value as RepositoryVisibility)) return value as RepositoryVisibility;
  console.warn(
    `repositoriesApi: unknown repository visibility "${value}" — falling back to the ` +
      `is_public boolean. This likely means the backend added a state the UI hasn't picked up yet.`,
  );
  return undefined;
}

/**
 * Attach `visibility` to a create/update body.
 *
 * `is_public` is sent alongside it, derived from `visibility` so the pair can
 * never contradict (the backend rejects a pair that disagrees with a 400). A
 * backend without artifact-keeper#3813 ignores the unknown `visibility` key and
 * acts on `is_public` alone, so Public <-> Private still takes effect there and
 * `internal` degrades to private (fails closed) instead of being silently
 * dropped. When no visibility is supplied the body is left untouched, so a
 * legacy `is_public`-only caller keeps working unchanged.
 */
function withVisibility<T extends object>(body: T, visibility?: RepositoryVisibility): T {
  return visibility === undefined
    ? body
    : { ...body, visibility, is_public: visibility === 'public' };
}

const REPO_FORMATS = new Set<RepositoryFormat>([
  'maven',
  'gradle',
  'pypi',
  'npm',
  'docker',
  'helm',
  'rpm',
  'debian',
  'go',
  'nuget',
  'rubygems',
  'conan',
  'cargo',
  'generic',
  'github',
  'mise',
  'aqua',
  'podman',
  'buildx',
  'oras',
  'wasm_oci',
  'helm_oci',
  'poetry',
  'jupyter',
  'conda',
  'yarn',
  'bower',
  'pnpm',
  'chocolatey',
  'powershell',
  'terraform',
  'opentofu',
  'alpine',
  'conda_native',
  'composer',
  'hex',
  'cocoapods',
  'swift',
  'pub',
  'sbt',
  'chef',
  'puppet',
  'ansible',
  'gitlfs',
  'vscode',
  'jetbrains',
  'agentplugins',
  'mcp',
  'huggingface',
  'mlmodel',
  'cran',
  'vagrant',
  'opkg',
  'pacman',
  'p2',
  'bazel',
  'protobuf',
  'incus',
  'lxc',
]);

function adaptRepository(sdk: RepositoryResponse): Repository {
  return {
    id: sdk.id,
    key: sdk.key,
    name: sdk.name,
    description: sdk.description ?? undefined,
    // SDK uses `format: string`; the local RepositoryFormat is a long narrow union.
    // Warn on unknown values so a newly-added backend format is observable rather
    // than silently coerced. 'generic' is the safe default the UI can render.
    format: narrowEnum(
      sdk.format,
      REPO_FORMATS,
      'generic',
      `repositoriesApi: unknown repository format "${sdk.format}" — defaulting to 'generic'. ` +
        `This likely means the backend added a format the SDK hasn't picked up yet.`,
    ),
    repo_type: narrowEnum(sdk.repo_type, REPO_TYPES, 'local'),
    // `format_key` (backend migration 065) links a Generic-format repository
    // to the WASM plugin format handler providing its custom layout. Backends
    // that omit it yield `null`.
    format_key: sdk.format_key ?? null,
    is_public: sdk.is_public,
    // `visibility` (backend artifact-keeper#3813) is the real state; `is_public` is
    // its deprecated boolean mirror and cannot express `internal`. A backend
    // that omits it yields `undefined`, and `resolveVisibility` falls back to the boolean
    // — which is why this must be forwarded rather than dropped: without it
    // every `internal` repository reads back as `private`.
    visibility: narrowVisibility(sdk.visibility),
    // `versioning_enabled` (artifact-keeper#2367) is now carried on the
    // generated SDK type; `?? false` stays defensive against a backend that
    // predates #2367 and omits the flag at runtime.
    versioning_enabled: sdk.versioning_enabled ?? false,
    storage_used_bytes: sdk.storage_used_bytes,
    // Virtual repositories only (artifact-keeper#4423).
    member_storage_used_bytes: sdk.member_storage_used_bytes ?? null,
    quota_bytes: sdk.quota_bytes ?? undefined,
    upstream_url: sdk.upstream_url ?? undefined,
    // artifact-keeper#4452, backend 1.11.0+. Absent means "cannot tell", which
    // the URL editor treats as "no embedded credentials".
    upstream_url_has_credentials: sdk.upstream_url_has_credentials,
    upstream_auth_type: sdk.upstream_auth_type ?? undefined,
    upstream_auth_configured: sdk.upstream_auth_configured,
    // --- 1.6.0 format-specific config (#602) ---
    // `has_trusted_gpg_key` (#2568) is required on the current SDK type but
    // `?? false` stays defensive against a backend/list handler that omits it.
    has_trusted_gpg_key: sdk.has_trusted_gpg_key ?? false,
    ...readRepodataFields(sdk),
    apt_origin: sdk.apt_origin ?? undefined,
    apt_label: sdk.apt_label ?? undefined,
    apt_release_version: sdk.apt_release_version ?? undefined,
    apt_description: sdk.apt_description ?? undefined,
    debian: sdk.debian
      ? {
          distribution_paths: sdk.debian.distribution_paths ?? undefined,
          components: sdk.debian.components ?? undefined,
          architectures: sdk.debian.architectures ?? undefined,
        }
      : undefined,
    npm_allowed_scopes: sdk.npm_allowed_scopes ?? undefined,
    npm_allowed_name_patterns: sdk.npm_allowed_name_patterns ?? undefined,
    npm_allow_unscoped: sdk.npm_allow_unscoped ?? undefined,
    // Package age policy (#265): null or absent when the repository has no
    // explicit setting.
    quarantine_enabled: sdk.quarantine_enabled ?? undefined,
    quarantine_duration_minutes: sdk.quarantine_duration_minutes ?? undefined,
    // Backend 1.11.0 (artifact-keeper#4018). Absent on older backends, and an
    // unrecognised value is kept raw rather than dropped.
    storage_backend: narrowStorageBackend(sdk.storage_backend),
    // MCP registry settings (artifact-keeper#5253): an MCP repository carries
    // them, every other one omits them.
    ...readMcpSettings(sdk),
    created_at: sdk.created_at,
    updated_at: sdk.updated_at,
  };
}

function adaptRepositoryList(sdk: RepositoryListResponse): PaginatedResponse<Repository> {
  return {
    items: sdk.items.map(adaptRepository),
    pagination: sdk.pagination,
  };
}

function adaptVirtualMember(sdk: VirtualMemberResponse): VirtualRepoMember {
  return {
    id: sdk.id,
    virtual_repo_id: '',
    member_repo_id: sdk.member_repo_id,
    member_repo_key: sdk.member_repo_key,
    member_repo_name: sdk.member_repo_name ?? undefined,
    member_repo_type: sdk.member_repo_type ?? undefined,
    priority: sdk.priority,
    created_at: sdk.created_at,
  };
}

function adaptVirtualMembersList(sdk: VirtualMembersListResponse): VirtualMembersResponse {
  return { members: sdk.members.map(adaptVirtualMember) };
}

export const repositoriesApi = {
  repodataSupport: requireRepodataSupport,

  list: async (params: ListRepositoriesParams = {}): Promise<PaginatedResponse<Repository>> => {
    const data = await unwrap(listRepositories({ query: params }));
    return adaptRepositoryList(assertData(data, 'repositoriesApi.list'));
  },

  get: async (key: string): Promise<Repository> => {
    const data = await unwrap(getRepository({ path: { key } }));
    return adaptRepository(assertData(data, 'repositoriesApi.get'));
  },

  create: async (input: CreateRepositoryRequest): Promise<Repository> => {
    // Default-zero creates retain their legacy wire shape on older backends.
    const depth = input.repodata_depth === 0 ? undefined : input.repodata_depth;
    await validateRepodataWrite(depth);
    const body: SdkCreateRepositoryRequest = {
      key: input.key,
      name: input.name,
      description: input.description,
      format: input.format,
      // #591: WASM plugin layouts are created as `format: "generic"` plus the
      // plugin's `format_key` (backend migration 065). Undefined for built-in
      // formats and dropped by JSON serialization.
      format_key: input.format_key,
      repo_type: input.repo_type,
      is_public: input.is_public,
      quota_bytes: input.quota_bytes,
      upstream_url: input.upstream_url,
      member_repos: input.member_repos,
      // #407: forward upstream auth so the create dialog actually persists
      // basic/bearer credentials. Previously these were dropped here, so the
      // form appeared to save but `repository_config` stayed empty and the
      // repo returned 401 on first proxy hit. The SDK type supports these
      // fields directly on CreateRepositoryRequest, so no separate
      // updateUpstreamAuth round-trip is needed.
      upstream_auth_type: input.upstream_auth_type,
      upstream_username: input.upstream_username,
      upstream_password: input.upstream_password,
      // --- 1.6.0 format-specific config (#602). Undefined fields are dropped
      // by JSON serialization, so a repo of another format sends none of them.
      trusted_gpg_key: input.trusted_gpg_key,
      ...(depth !== undefined ? { repodata_depth: depth } : {}),
      // Upstream mode a Remote is born with (#1094, artifact-keeper#5406).
      // Sent only for a Remote, which is the only type the backend accepts it
      // on; `online` is the default and is omitted, so an ordinary create keeps
      // its wire shape.
      ...(input.repo_type === 'remote' && input.upstream_mode === 'cache_only'
        ? { upstream_mode: input.upstream_mode }
        : {}),
      apt_origin: input.apt_origin,
      apt_label: input.apt_label,
      apt_release_version: input.apt_release_version,
      apt_description: input.apt_description,
      debian: input.debian,
      npm_allowed_scopes: input.npm_allowed_scopes,
      npm_allowed_name_patterns: input.npm_allowed_name_patterns,
      npm_allow_unscoped: input.npm_allow_unscoped,
      // MCP registry settings (artifact-keeper#5253); only the keys set are
      // sent, so a repository of another format sends none of them.
      ...mcpSettingsBody(input),
    };
    const data = await unwrap(createRepository({ body: withVisibility(body, input.visibility) }));
    const repository = assertData(data, 'repositoriesApi.create');
    verifyRepodataWrite(repository, depth);
    return adaptRepository(repository);
  },

  update: async (key: string, input: Partial<CreateRepositoryRequest>): Promise<Repository> => {
    await validateRepodataWrite(input.repodata_depth);
    // `versioning_enabled` (artifact-keeper#2367) is now on the generated SDK
    // request type. When omitted the backend leaves the flag unchanged.
    const body: SdkUpdateRepositoryRequest = {
      name: input.name,
      description: input.description,
      is_public: input.is_public,
      quota_bytes: input.quota_bytes,
      key: input.key,
      versioning_enabled: input.versioning_enabled,
      // Replace a Remote's upstream URL (artifact-keeper#4467). Omitted when
      // undefined, so an unrelated edit never rewrites it.
      upstream_url: input.upstream_url,
      // --- 1.6.0 format-specific config (#602). `trusted_gpg_key` uses
      // three-way semantics: omit (undefined) = unchanged, `null` = clear,
      // string = set. Undefined fields are dropped by JSON serialization.
      trusted_gpg_key: input.trusted_gpg_key,
      ...(input.repodata_depth !== undefined ? { repodata_depth: input.repodata_depth } : {}),
      apt_origin: input.apt_origin,
      apt_label: input.apt_label,
      apt_release_version: input.apt_release_version,
      apt_description: input.apt_description,
      debian: input.debian,
      npm_allowed_scopes: input.npm_allowed_scopes,
      npm_allowed_name_patterns: input.npm_allowed_name_patterns,
      npm_allow_unscoped: input.npm_allow_unscoped,
      // MCP registry settings (artifact-keeper#5253). Omitted = unchanged.
      ...mcpSettingsBody(input),
    };
    const data = await unwrap(
      updateRepository({ path: { key }, body: withVisibility(body, input.visibility) }),
    );
    const repository = assertData(data, 'repositoriesApi.update');
    verifyRepodataWrite(repository, input.repodata_depth);
    return adaptRepository(repository);
  },

  /**
   * The background job a 1.12.0+ backend answers with (202), or `null` from a
   * backend that deletes synchronously (200/204) (#1048).
   */
  delete: async (key: string): Promise<RepositoryDeleteJob | null> => {
    const body: unknown = await unwrap(deleteRepository({ path: { key } }));
    return parseRepositoryDeleteJob(body);
  },

  // Virtual repository member management
  listMembers: async (repoKey: string): Promise<VirtualMembersResponse> => {
    const request = listVirtualMembers({ path: { key: repoKey } });
    const data = await unwrap(request);
    const { response } = await request;
    return {
      ...adaptVirtualMembersList(assertData(data, 'repositoriesApi.listMembers')),
      notice: response?.headers.get('X-AK-Virtual-Members-Notice') ?? undefined,
    };
  },

  addMember: async (repoKey: string, memberKey: string, priority?: number): Promise<VirtualRepoMember> => {
    const data = await unwrap(addVirtualMember({
      path: { key: repoKey },
      body: { member_key: memberKey, priority },
    }));
    return adaptVirtualMember(assertData(data, 'repositoriesApi.addMember'));
  },

  removeMember: async (repoKey: string, memberKey: string): Promise<void> => {
    await unwrap(removeVirtualMember({ path: { key: repoKey, member_key: memberKey } }));
  },

  reorderMembers: async (repoKey: string, members: ReorderMemberInput[]): Promise<VirtualMembersResponse> => {
    const data = await unwrap(updateVirtualMembers({
      path: { key: repoKey },
      body: { members },
    }));
    return adaptVirtualMembersList(assertData(data, 'repositoriesApi.reorderMembers'));
  },

  // Upstream authentication management
  updateUpstreamAuth: async (repoKey: string, payload: UpstreamAuthPayload): Promise<void> => {
    await apiFetch<void>(`/api/v1/repositories/${encodeURIComponent(repoKey)}/upstream-auth`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  testUpstream: async (repoKey: string): Promise<{ success: boolean; message?: string }> => {
    return apiFetch(`/api/v1/repositories/${encodeURIComponent(repoKey)}/test-upstream`, {
      method: 'POST',
    });
  },

  // Routing rules management (issue #263). The generated SDK does not yet expose
  // these endpoints, so they go through the shared apiFetch wrapper, the same
  // pattern used for upstream-auth and test-upstream above.
  getRoutingRules: async (repoKey: string): Promise<RoutingRulesResponse> => {
    return apiFetch<RoutingRulesResponse>(
      `/api/v1/repositories/${encodeURIComponent(repoKey)}/routing-rules`
    );
  },

  setRoutingRules: async (
    repoKey: string,
    rules: RoutingRule[]
  ): Promise<RoutingRulesResponse> => {
    return apiFetch<RoutingRulesResponse>(
      `/api/v1/repositories/${encodeURIComponent(repoKey)}/routing-rules`,
      {
        method: 'POST',
        body: JSON.stringify({ rules }),
      }
    );
  },

  deleteRoutingRules: async (repoKey: string): Promise<void> => {
    await apiFetch<void>(
      `/api/v1/repositories/${encodeURIComponent(repoKey)}/routing-rules`,
      { method: 'DELETE' }
    );
  },

  // Read a staging repo's linked release target (#260). The plain repository
  // GET omits the link, so it lives on the promotion endpoint.
  getReleaseTarget: async (repoKey: string): Promise<ReleaseTargetInfo> => {
    return apiFetch<ReleaseTargetInfo>(
      `/api/v1/promotion/repositories/${encodeURIComponent(repoKey)}/release-target`
    );
  },

  // Save the link via PATCH (empty string unlinks). Sent through apiFetch since
  // the SDK's UpdateRepositoryRequest may not carry this field yet.
  setReleaseTarget: async (
    repoKey: string,
    releaseRepositoryKey: string
  ): Promise<Repository> => {
    const sdk = await apiFetch<RepositoryResponse>(
      `/api/v1/repositories/${encodeURIComponent(repoKey)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ release_repository_key: releaseRepositoryKey }),
      }
    );
    return adaptRepository(sdk);
  },

  /**
   * Configure the package age policy (quarantine-on-release) for a repository.
   *
   * Sends `quarantine_enabled` and `quarantine_duration_minutes` to the
   * repository update endpoint. Uses `apiFetch` rather than the SDK because
   * those fields are not in the generated `UpdateRepositoryRequest` yet.
   *
   * When `enabled` is false, callers send the stored duration back, so that
   * re-enabling does not lose the previously configured window.
   *
   * Backend 1.10.0 (artifact-keeper#3647) answers 400 when `enabled` is true on
   * a `remote` or `virtual` repository; from 1.11.0 (artifact-keeper#4264)
   * only `virtual` is refused. Callers must check `supportsAgePolicy` with the
   * backend version first and surface the rejection message when a request is
   * sent anyway.
   */
  updateAgePolicy: async (repoKey: string, payload: AgePolicyPayload): Promise<void> => {
    await apiFetch<void>(`/api/v1/repositories/${encodeURIComponent(repoKey)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        quarantine_enabled: payload.enabled,
        quarantine_duration_minutes: payload.duration_minutes,
      }),
    });
  },

  /**
   * Read the proxy cache TTL for a repository (#448).
   *
   * The backend's GET endpoint is permissive: it returns 200 with the
   * effective TTL (falling back to the default of 86400s = 24h when no value
   * is stored) for *any* repo type, even though writes are gated to Remote.
   * The UI gates the section on `repository.repo_type === 'remote'`, but
   * keeping the read here unconditional preserves the contract documented in
   * artifact-keeper#917 and matches what the existing UI probes already do
   * for other repo types.
   */
  getCacheTtl: async (repoKey: string): Promise<CacheTtlResponse> => {
    const data = await unwrap(getCacheTtl({ path: { key: repoKey } }));
    return assertData(data, 'repositoriesApi.getCacheTtl');
  },

  /**
   * Set the proxy cache TTL for a Remote (proxy) repository (#448).
   *
   * Backend rejects writes against non-Remote repos with 400; callers should
   * gate the UI on `repository.repo_type === 'remote'` rather than relying
   * on the server-side rejection alone, so operators don't compose changes
   * that fail at save time.
   */
  setCacheTtl: async (repoKey: string, cacheTtlSeconds: number): Promise<CacheTtlResponse> => {
    const data = await unwrap(setCacheTtl({
      path: { key: repoKey },
      body: { cache_ttl_seconds: cacheTtlSeconds },
    }));
    return assertData(data, 'repositoriesApi.setCacheTtl');
  },

  /**
   * Read a repository's upstream mode (#1094, artifact-keeper#5315).
   *
   * Resolves `null` when the backend cannot answer it: a backend that
   * predates the route answers 404, and a body that is not a full
   * `{ upstream_mode, effective_upstream_mode }` cannot say what the proxy
   * enforces. Callers hide the mode then rather than show it wrong. The GET is
   * permissive for every repository type (non-Remotes report `online`), so
   * callers gate it on `repo_type === 'remote'`.
   */
  getUpstreamMode: async (repoKey: string): Promise<UpstreamModeInfo | null> => {
    let raw: unknown;
    try {
      raw = await apiFetch<unknown>(
        `/api/v1/repositories/${encodeURIComponent(repoKey)}/upstream-mode`,
      );
    } catch (err) {
      const status = (err as { status?: unknown } | null)?.status;
      if (status === 404 || status === 405 || status === 501) return null;
      // A proxy's HTML page in place of JSON.
      if (err instanceof SyntaxError) return null;
      throw err;
    }
    return parseUpstreamMode(raw);
  },

  /**
   * Set a Remote repository's upstream mode (#1094). The backend requires the
   * `write:repositories` scope and repository administration, and refuses
   * (400) any other repository type.
   */
  setUpstreamMode: async (repoKey: string, mode: UpstreamMode): Promise<UpstreamModeInfo> => {
    const raw = await apiFetch<unknown>(
      `/api/v1/repositories/${encodeURIComponent(repoKey)}/upstream-mode`,
      { method: 'PUT', body: JSON.stringify({ upstream_mode: mode }) },
    );
    const info = parseUpstreamMode(raw);
    if (!info) throw new Error('The backend did not confirm the upstream mode.');
    return info;
  },
};

/**
 * Outcome of creating a Remote with a requested upstream mode: `applied` when
 * the backend reports it stored, `unsupported` when the backend has no upstream
 * mode at all (it ignored the field and the repository is online).
 */
export type CreatedUpstreamModeOutcome = 'applied' | 'unsupported';

/**
 * Confirm the upstream mode a Remote was created with (#1094).
 *
 * Create applies `upstream_mode` atomically from artifact-keeper#5406, and
 * older backends drop the unknown field without a word. Read it back so the UI
 * never claims a cache-only Remote that is online. A backend with the
 * upstream-mode route that did not take the field on create gets it set with
 * `PUT` instead.
 */
export async function confirmCreatedUpstreamMode(
  repoKey: string,
  mode: UpstreamMode,
): Promise<CreatedUpstreamModeOutcome> {
  const current = await repositoriesApi.getUpstreamMode(repoKey);
  if (!current) return 'unsupported';
  if (current.upstream_mode === mode) return 'applied';
  await repositoriesApi.setUpstreamMode(repoKey, mode);
  return 'applied';
}
