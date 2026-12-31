// Quality gate and health score types

/** Description and score/issue limits shared by a gate and its create/update requests. */
interface QualityGateLimits {
  description?: string | null;
  min_health_score?: number | null;
  min_security_score?: number | null;
  min_quality_score?: number | null;
  min_metadata_score?: number | null;
  max_critical_issues?: number | null;
  max_high_issues?: number | null;
  max_medium_issues?: number | null;
}

export interface QualityGate extends QualityGateLimits {
  id: string;
  repository_id?: string | null;
  name: string;
  required_checks: string[];
  enforce_on_promotion: boolean;
  enforce_on_download: boolean;
  action: string; // 'allow' | 'warn' | 'block'
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateQualityGateRequest extends QualityGateLimits {
  repository_id?: string | null;
  name: string;
  required_checks?: string[];
  enforce_on_promotion?: boolean;
  enforce_on_download?: boolean;
  action?: string;
}

export interface UpdateQualityGateRequest
  extends Omit<CreateQualityGateRequest, "repository_id" | "name"> {
  name?: string;
  is_enabled?: boolean;
}

export interface ArtifactHealth {
  artifact_id: string;
  /**
   * `null` when the artifact is unrated: no security, license, quality or
   * metadata score exists for it (backend 1.13.0, artifact-keeper#5656).
   * Never `null` on a 1.12.x backend, which scored such an artifact 100 / A.
   */
  health_score: number | null;
  health_grade: string | null;
  security_score?: number | null;
  license_score?: number | null;
  quality_score?: number | null;
  metadata_score?: number | null;
  total_issues: number;
  critical_issues: number;
  checks_passed: number;
  checks_total: number;
  last_checked_at?: string | null;
}

export interface RepoHealth {
  repository_id: string;
  repository_key: string;
  health_score: number;
  health_grade: string;
  avg_security_score?: number | null;
  avg_license_score?: number | null;
  avg_quality_score?: number | null;
  avg_metadata_score?: number | null;
  artifacts_evaluated: number;
  artifacts_passing: number;
  artifacts_failing: number;
  last_evaluated_at?: string | null;
}

export interface HealthDashboard {
  total_repositories: number;
  total_artifacts_evaluated: number;
  avg_health_score: number;
  repos_grade_a: number;
  repos_grade_b: number;
  repos_grade_c: number;
  repos_grade_d: number;
  repos_grade_f: number;
  repositories: RepoHealth[];
}

// Action badge colors
export const ACTION_COLORS: Record<string, string> = {
  allow: "bg-success/10 text-success border-success/30",
  warn: "bg-warning/10 text-warning border-warning/30",
  block: "bg-destructive/10 text-destructive border-destructive/30",
};

export const GRADE_COLORS: Record<string, string> = {
  A: "bg-success/10 text-success",
  B: "bg-info/10 text-info",
  C: "bg-warning/10 text-warning",
  D: "bg-chart-2/10 text-chart-2",
  F: "bg-destructive/10 text-destructive",
};

/** The check types the backend runs and stores; a gate compares these names. */
export const CHECK_TYPES = [
  "metadata_completeness",
  "helm_lint",
] as const;

export const CHECK_TYPE_LABELS: Record<string, string> = {
  metadata_completeness: "Metadata completeness",
  helm_lint: "Helm lint",
};
