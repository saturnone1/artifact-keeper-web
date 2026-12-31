// Promotion workflow types for staging -> release promotion

export interface PolicyViolation {
  rule: string;
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  message: string;
  details?: Record<string, unknown>;
}

export interface CveSummary {
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  total_count: number;
  open_cves: string[];
}

export interface LicenseSummary {
  licenses_found: string[];
  denied_licenses: string[];
  unknown_licenses: string[];
}

export interface PolicyEvaluationResult {
  passed: boolean;
  action: 'allow' | 'warn' | 'block';
  violations: PolicyViolation[];
  cve_summary?: CveSummary;
  license_summary?: LicenseSummary;
}

export interface PromoteArtifactRequest {
  target_repository: string;
  skip_policy_check?: boolean;
  notes?: string;
}

export interface BulkPromoteRequest {
  target_repository: string;
  artifact_ids: string[];
  skip_policy_check?: boolean;
  notes?: string;
}

/**
 * One promotion gate's decision for one artifact (backend 1.11.0): e.g.
 * `attestation` (a verified publish attestation), `vulnerability_scan`,
 * `license`. Absent on older backends, which report only `message` and
 * `policy_violations`.
 */
export interface PromotionGateResult {
  rule: string;
  passed: boolean;
  reason?: string;
}

/**
 * What followed the bytes into the target (backend 1.12.0, artifact-keeper#5224).
 * The backend sends null when nothing was copied.
 */
export interface PromotionScanState {
  verdict_carried: boolean;
  verdict_not_carried_reason: string | null;
  acknowledgements_carried: number;
  /** Decisions the promoter could not carry: the finding is open in the target. */
  acknowledgements_left_behind: number;
}

export interface PromotionResponse {
  promoted: boolean;
  source: string;
  target: string;
  promotion_id?: string;
  policy_violations: PolicyViolation[];
  message?: string;
  gate_results?: PromotionGateResult[];
  scan_state?: PromotionScanState;
}

export interface BulkPromotionResponse {
  total: number;
  promoted: number;
  failed: number;
  results: PromotionResponse[];
}

export interface RejectArtifactRequest {
  reason: string;
  notes?: string;
}

export interface RejectArtifactResponse {
  rejected: boolean;
  artifact_id: string;
  reason: string;
  message?: string;
}

export type PromotionHistoryStatus = 'promoted' | 'rejected' | 'pending_approval';

export interface PromotionHistoryEntry {
  id: string;
  artifact_id: string;
  artifact_path: string;
  source_repo_key: string;
  target_repo_key: string;
  promoted_by?: string;
  promoted_by_username?: string;
  policy_result?: PolicyEvaluationResult;
  notes?: string;
  status?: PromotionHistoryStatus;
  rejection_reason?: string;
  created_at: string;
}

export interface PromotionHistoryResponse {
  items: PromotionHistoryEntry[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

/** The latest promotion of an artifact out of its repository. */
export interface LastPromotion {
  /** `null` when the caller cannot read the target repository. */
  target_repo_key: string | null;
  promoted_at: string;
}

// Staging artifact extends base Artifact with policy status
export interface StagingArtifact {
  id: string;
  repository_key: string;
  path: string;
  name: string;
  version?: string;
  size_bytes: number;
  checksum_sha256: string;
  content_type: string;
  download_count: number;
  created_at: string;
  last_promotion?: LastPromotion;
  // Policy evaluation status
  policy_status?: 'passing' | 'failing' | 'pending' | 'warning' | 'rejected' | 'promoted';
  policy_result?: PolicyEvaluationResult;
}

// Badge colors for policy status
export const POLICY_STATUS_COLORS = {
  passing: 'bg-success/10 text-success border-success/30',
  failing: 'bg-destructive/10 text-destructive border-destructive/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  pending: 'bg-secondary text-secondary-foreground border-border',
  rejected: 'bg-destructive/10 text-destructive border-destructive/30',
  promoted: 'bg-success/10 text-success border-success/30',
} as const;

// Severity colors for violations
export const SEVERITY_COLORS = {
  critical: 'bg-destructive text-primary-foreground',
  high: 'bg-chart-2 text-primary-foreground',
  medium: 'bg-warning text-primary-foreground',
  low: 'bg-info text-primary-foreground',
  info: 'bg-secondary text-secondary-foreground',
} as const;

// Badge colors for promotion history status
export const PROMOTION_HISTORY_STATUS_COLORS = {
  promoted: 'bg-success/10 text-success border-success/30',
  rejected: 'bg-destructive/10 text-destructive border-destructive/30',
  pending_approval: 'bg-warning/10 text-warning border-warning/30',
} as const;

// Approval request types for promotion approval workflow

export interface ApprovalRequest {
  id: string;
  artifact_id: string;
  source_repository: string;
  target_repository: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_by: string;
  requested_by_username?: string | null;
  requested_at: string;
  reviewed_by?: string;
  reviewed_by_username?: string | null;
  reviewed_at?: string;
  review_notes?: string;
  policy_result?: PolicyEvaluationResult;
  notes?: string;
  /**
   * The sha256 of the content the request was filed for (artifact-keeper#7452).
   * Absent on an older backend. `null` on a request filed before the backend
   * recorded it: that request can only be rejected and filed again.
   */
  artifact_checksum_sha256?: string | null;
}

export interface ApprovalListResponse {
  items: ApprovalRequest[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

export const APPROVAL_STATUS_COLORS = {
  pending: 'bg-warning/10 text-warning border-warning/30',
  approved: 'bg-success/10 text-success border-success/30',
  rejected: 'bg-destructive/10 text-destructive border-destructive/30',
} as const;
