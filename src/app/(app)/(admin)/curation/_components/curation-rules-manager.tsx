"use client";

import { useTranslations } from "next-intl";

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Trash2,
  Pencil,
  AlertCircle,
  RotateCcw,
  Loader2,
  ShieldCheck,
  TrendingDown,
  Filter,
} from "lucide-react";
import { toast } from "sonner";

import {
  INVALID_RULE_NOTE,
  curationRulesApi,
  type CurationRule,
  type CreateRuleRequest,
  type RuleType,
  type RuleAction,
  type PublisherMatch,
  type PublisherTrustAction,
  type PublisherTrustSettings,
  RULE_ACTIONS,
  RULE_TYPES,
  PUBLISHER_MATCHES,
  PUBLISHER_TRUST_ACTIONS,
  readPublisherTrust,
  parseList,
  clampDistance,
} from "@/lib/api/curation-rules";
import { useRepositories } from "@/hooks/use-repositories";
import { isCondaFormat } from "@/lib/conda";
import { mutationErrorToast, toUserMessage } from "@/lib/error-utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

const QUERY_KEY = ["curation-rules"];

const RULE_TYPE_LABELS: Record<RuleType, string> = {
  pattern: "Pattern",
  publisher_trust: "Publisher trust",
  popularity: "Popularity",
};

const RULE_TYPE_ICONS: Record<RuleType, typeof Filter> = {
  pattern: Filter,
  publisher_trust: ShieldCheck,
  popularity: TrendingDown,
};

const PUBLISHER_MATCH_LABELS: Record<PublisherMatch, string> = {
  attestation: "Attestation",
  metadata: "Declared metadata",
};

// What each mode actually checks today (backend publisher_trust.rs and the
// attestation verifier). Keep these honest: only PyPI attestations are
// cryptographically verified; npm is recorded as unsupported and conda's
// CEP-27 verifier is not wired to ingestion yet (artifact-keeper#4155).
const PUBLISHER_MATCH_HELP: Record<PublisherMatch, string> = {
  attestation:
    "A listed publisher counts only when its identity comes from a provenance " +
    "attestation the server has cryptographically verified (Sigstore " +
    "signature, certificate chain and transparency-log entry). Today that " +
    "verification runs for PyPI only: npm attestations are held for review, " +
    "and conda packages cannot satisfy this mode yet.",
  metadata:
    "Also accepts the author or maintainer name the package declares about " +
    "itself (PyPI author/maintainer, npm publisher/maintainers, conda " +
    "about.json maintainer). This trusts publisher metadata, not a verified " +
    "signature: anyone can publish a package claiming a trusted name. It is " +
    "the only publisher signal conda packages carry today.",
};

const PUBLISHER_ACTION_HELP: Record<PublisherTrustAction, string> = {
  block: "Block packages that are not from a trusted publisher; trusted ones are allowed.",
  allow: "Allow packages from a trusted publisher; send everything else to review.",
  flag:
    "Watch mode: send packages from the listed publishers to review and let " +
    "everything else through. Not a gate.",
};

/** A value the backend accepts is shown as-is; anything else is labelled. */
function unknownLabel(known: string, raw: string): string {
  return known === "unknown" ? `Unknown: ${raw}` : known;
}

// ---------------------------------------------------------------------------
// Form state — one flat object covering every engine's fields. `toRequest`
// projects only the fields relevant to the selected `rule_type` into `config`.
// ---------------------------------------------------------------------------

/** `popularity` `config.ascii_lookalikes` values (backend 1.13.0, #5840). */
type AsciiLookalikes = "block" | "flag";

interface RuleFormState {
  rule_type: RuleType;
  scope: "repository" | "global";
  staging_repo_id: string; // "" => omitted
  package_pattern: string;
  version_constraint: string;
  architecture: string;
  action: string;
  priority: number | undefined; // undefined while the field is empty
  reason: string;
  enabled: boolean;
  // publisher_trust
  trusted_publishers: string; // comma/newline separated
  pt_match: string;
  pt_action: string;
  // popularity
  min_downloads: number | undefined;
  max_distance: number;
  typosquat_check: boolean;
  homoglyph_check: boolean;
  affix_check: boolean;
  affix_max_downloads: number | undefined;
  pop_action: string;
  popular_packages: string; // comma/newline separated
  block_typosquat: boolean;
  block_unknown: boolean;
  download_name_checks: boolean;
  ascii_lookalikes: AsciiLookalikes;
  /**
   * The config of the rule being edited, as stored. `PUT` replaces the whole
   * rule, so `toRequest` writes the form's keys over this one and every key
   * the form does not show (or hides right now) is sent back unchanged
   * (#1283). Ignored when the rule type is changed in the form. Absent for a
   * new rule.
   */
  stored?: { rule_type: RuleType; config: Record<string, unknown> };
}

/**
 * Whether the rule's version constraint is evaluated with conda semantics:
 * the target staging repository is conda, or the rule is global (it then
 * also applies to conda repositories). artifact-keeper#4141.
 */
export function condaVersionHelp(
  form: Pick<RuleFormState, "scope" | "staging_repo_id">,
  stagingRepos: Array<{ id: string; format: string }>,
): boolean {
  if (form.scope === "global") return true;
  const repo = stagingRepos.find((r) => r.id === form.staging_repo_id);
  return isCondaFormat(repo?.format);
}

/**
 * Conda version-constraint help (#916). Since artifact-keeper#4141 a conda
 * repository's version constraint is a conda version spec evaluated with
 * rattler: conda ordering (pre-releases below releases, epochs), `*` globs,
 * and comma-joined bounds. It is not a full MatchSpec: no package name and
 * no build string, and a bare or `=` version is exact, not a prefix.
 */
function CondaVersionHelp({ global }: { global: boolean }) {
  const t = useTranslations("curation");
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1" data-testid="conda-version-help">
      <p className="font-medium text-foreground">
        {global ? "For conda repositories, the" : "The"} {t("versionIsAConda_vIt5")}
      </p>
      <ul className="list-disc pl-4 space-y-0.5">
        <li>
          <code>1.2.*</code>: every 1.2 release (1.2, 1.2.0, 1.2.9).
        </li>
        <li>
          <code>&gt;=1.2,&lt;2</code>: from 1.2 up to, not including, 2. Conda orders
          pre-releases below their release, so <code>2.0a1</code> is inside this range
          and <code>&lt;2.0a0</code> excludes it.
        </li>
        <li>
          <code>1.2.3</code> or <code>=1.2.3</code>: exactly that version. Unlike a
          conda MatchSpec, <code>=1.2</code> here is not a prefix match; write{" "}
          <code>1.2.*</code>.
        </li>
      </ul>
      <p>
        Build strings (for example <code>py311_0</code>) are not matched by
        curation rules; the rule applies to every build of a matching version.
      </p>
    </div>
  );
}

const emptyForm: RuleFormState = {
  rule_type: "pattern",
  scope: "repository",
  staging_repo_id: "",
  package_pattern: "*",
  version_constraint: "*",
  architecture: "*",
  action: "block",
  priority: 100,
  reason: "",
  enabled: true,
  trusted_publishers: "",
  pt_match: "attestation",
  pt_action: "flag",
  min_downloads: undefined,
  max_distance: 2,
  typosquat_check: true,
  homoglyph_check: false,
  affix_check: false,
  affix_max_downloads: 1000,
  pop_action: "flag",
  popular_packages: "",
  block_typosquat: false,
  block_unknown: false,
  download_name_checks: false,
  ascii_lookalikes: "flag",
};

/**
 * Whether the all-ASCII lookalike choice applies: it only changes what a
 * download name check does with a typo-squat match it would block
 * (backend `evaluate_name_only`).
 */
function showsAsciiLookalikes(f: RuleFormState): boolean {
  return f.typosquat_check && f.block_typosquat && f.download_name_checks;
}

function buildConfig(f: RuleFormState): Record<string, unknown> {
  // Start from the stored config so keys the form does not edit survive the
  // replacing PUT (#1283). A rule whose type changed starts empty: the old
  // engine's keys mean nothing to the new one.
  const stored =
    f.stored && f.stored.rule_type === f.rule_type ? f.stored.config : {};
  if (f.rule_type === "publisher_trust") {
    return {
      ...stored,
      trusted_publishers: parseList(f.trusted_publishers),
      match: f.pt_match,
      action: f.pt_action,
    };
  }
  if (f.rule_type === "popularity") {
    const config: Record<string, unknown> = {
      ...stored,
      typosquat_check: f.typosquat_check,
      action: f.pop_action,
    };
    // A cleared field removes its key, so the backend default applies again.
    if (f.min_downloads != null) config.min_downloads = f.min_downloads;
    else delete config.min_downloads;
    // Fields hidden by a parent toggle are not written; their stored values
    // stay as they were.
    if (f.pop_action === "block") config.block_unknown = f.block_unknown;
    if (f.typosquat_check) {
      config.max_distance = clampDistance(f.max_distance);
      config.homoglyph_check = f.homoglyph_check;
      config.affix_check = f.affix_check;
      if (f.affix_check) {
        config.affix_max_downloads = f.affix_max_downloads ?? 1000;
      }
      config.block_typosquat = f.block_typosquat;
      config.download_name_checks = f.download_name_checks;
      if (showsAsciiLookalikes(f)) config.ascii_lookalikes = f.ascii_lookalikes;
    }
    const popular = parseList(f.popular_packages);
    if (popular.length > 0) config.popular_packages = popular;
    else delete config.popular_packages;
    return config;
  }
  // pattern: no engine-specific config; keep whatever is stored.
  return { ...stored };
}

/**
 * The top-level `action` column must be `allow` or `block` (a DB constraint),
 * but only pattern rules read it. Typed rules decide from `config.action`, so
 * store the matching column value to keep the two from contradicting each
 * other in the list.
 */
function topLevelAction(f: RuleFormState): RuleAction {
  if (f.rule_type === "publisher_trust") {
    return f.pt_action === "block" ? "block" : "allow";
  }
  if (f.rule_type === "popularity") {
    return f.pop_action === "block" ? "block" : "allow";
  }
  return f.action === "allow" ? "allow" : "block";
}

export function toRequest(f: RuleFormState): CreateRuleRequest {
  return {
    rule_type: f.rule_type,
    scope: f.scope,
    staging_repo_id:
      f.scope === "global" || f.staging_repo_id === ""
        ? null
        : f.staging_repo_id,
    package_pattern: f.package_pattern.trim() || "*",
    version_constraint: f.version_constraint.trim() || "*",
    architecture: f.architecture.trim() || "*",
    action: topLevelAction(f),
    priority: f.priority ?? 100,
    reason: f.reason.trim(),
    enabled: f.enabled,
    config: buildConfig(f),
  };
}

function formFromRule(r: CurationRule): RuleFormState {
  const c = r.config ?? {};
  const asList = (v: unknown): string =>
    Array.isArray(v) ? (v as unknown[]).map(String).join(", ") : "";
  const asNum = (v: unknown): number | undefined =>
    typeof v === "number" ? v : undefined;
  const asBool = (v: unknown, dflt: boolean): boolean =>
    typeof v === "boolean" ? v : dflt;
  // An unrecognised stored match/action leaves the select empty so the admin
  // has to pick a valid value before saving; it is never silently replaced.
  const pt = r.rule_type === "publisher_trust" ? readPublisherTrust(c) : null;
  return {
    rule_type: r.rule_type,
    scope: r.scope,
    staging_repo_id: r.staging_repo_id ?? "",
    package_pattern: r.package_pattern,
    version_constraint: r.version_constraint,
    architecture: r.architecture,
    action: r.action === "allow" ? "allow" : "block",
    priority: r.priority,
    reason: r.reason ?? "",
    enabled: r.enabled,
    trusted_publishers: asList(c.trusted_publishers),
    pt_match: pt ? (pt.match === "unknown" ? "" : pt.match) : "attestation",
    pt_action: pt ? (pt.action === "unknown" ? "" : pt.action) : "flag",
    min_downloads: asNum(c.min_downloads),
    max_distance: clampDistance(asNum(c.max_distance)),
    typosquat_check: asBool(c.typosquat_check, true),
    // A missing key reads as the backend default (on), so saving a rule
    // written without it does not turn the check off.
    homoglyph_check: asBool(c.homoglyph_check, true),
    affix_check: asBool(c.affix_check, true),
    affix_max_downloads: asNum(c.affix_max_downloads) ?? 1000,
    pop_action:
      r.rule_type === "popularity" && typeof c.action === "string"
        ? c.action
        : "flag",
    popular_packages: asList(c.popular_packages),
    block_typosquat: asBool(c.block_typosquat, false),
    block_unknown: asBool(c.block_unknown, false),
    download_name_checks: asBool(c.download_name_checks, false),
    // Migration 421 stamps "block" on rules that had block_typosquat before
    // 1.13.0; anything but "block" reads as the backend default "flag".
    ascii_lookalikes: c.ascii_lookalikes === "block" ? "block" : "flag",
    stored: { rule_type: r.rule_type, config: c },
  };
}

/** What a popularity rule does, from its config: it ignores the rule's `action`. */
function popularityAction(config: Record<string, unknown>): string {
  const action = config.action === "block" ? "block" : "flag";
  const blocksTyposquats =
    action === "flag" && config.block_typosquat === true && config.typosquat_check !== false;
  return blocksTyposquats ? "flag, blocks typosquats" : action;
}

function numField(v: string): number | undefined {
  const n = Number.parseInt(v, 10);
  return Number.isNaN(n) ? undefined : n;
}

export function CurationRulesManager() {
  const tk = useTranslations("curation");
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CurationRule | null>(null);
  const [form, setForm] = useState<RuleFormState>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<CurationRule | null>(null);

  const { data: rules, isLoading, isError, error, refetch, isFetching } =
    useQuery({
      queryKey: QUERY_KEY,
      queryFn: () => curationRulesApi.list(),
    });

  const { data: repos } = useRepositories({ per_page: 1000 });
  const stagingRepos = useMemo(
    () => (repos?.items ?? []).filter((r) => r.repo_type === "staging"),
    [repos?.items],
  );
  const repoKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of repos?.items ?? []) map.set(r.id, r.key);
    return (id: string | null | undefined) => (id ? map.get(id) ?? id : null);
  }, [repos?.items]);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const saveMutation = useMutation({
    mutationFn: (vars: { id: string | null; form: RuleFormState }) => {
      const req = toRequest(vars.form);
      return vars.id
        ? curationRulesApi.update(vars.id, req)
        : curationRulesApi.create(req);
    },
    onSuccess: (_r, vars) => {
      invalidate();
      setDialogOpen(false);
      setEditing(null);
      setForm(emptyForm);
      toast.success(vars.id ? "Rule updated" : "Rule created");
    },
    onError: mutationErrorToast(tk("failedToSaveRule_dJDL")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => curationRulesApi.remove(id),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
      toast.success(tk("ruleDeleted_SLEy"));
    },
    onError: mutationErrorToast(tk("failedToDeleteRule_C4ei")),
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }
  function openEdit(r: CurationRule) {
    setEditing(r);
    setForm(formFromRule(r));
    setDialogOpen(true);
  }

  const canSave =
    !saveMutation.isPending &&
    (form.rule_type !== "publisher_trust" ||
      (parseList(form.trusted_publishers).length > 0 &&
        (PUBLISHER_MATCHES as readonly string[]).includes(form.pt_match) &&
        (PUBLISHER_TRUST_ACTIONS as readonly string[]).includes(form.pt_action)));

  // The publisher_trust config of the rule being edited, as stored, so the
  // form can say which values the backend does not recognise.
  const editingPt = useMemo(
    () =>
      editing?.rule_type === "publisher_trust"
        ? readPublisherTrust(editing.config)
        : null,
    [editing],
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    saveMutation.mutate({ id: editing?.id ?? null, form });
  }

  const rows = useMemo(() => rules ?? [], [rules]);
  // Read each publisher_trust config once per fetch (the reader warns on
  // unknown values, which should not repeat on every render).
  const ptById = useMemo(() => {
    const map = new Map<string, PublisherTrustSettings>();
    for (const r of rows) {
      if (r.rule_type === "publisher_trust") {
        map.set(r.id, readPublisherTrust(r.config));
      }
    }
    return map;
  }, [rows]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Standing policy the curation queue is evaluated against: pattern,
          publisher-trust, and popularity (typo-squat) gates. On an MCP remote,
          a pattern matches the full server name, so a namespace glob such as{" "}
          <code className="font-mono text-xs">io.github.acme/*</code> covers a
          whole publisher.
        </p>
        <Button onClick={openCreate}>
          <Plus className="size-4" />
          {tk("newRule_DVzZ")}
        </Button>
      </div>

      {isLoading && (
        <div className="space-y-2" role="status" aria-busy="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!isLoading && isError && (
        <div
          className="flex flex-col items-center justify-center py-12 text-center"
          role="alert"
        >
          <AlertCircle className="size-8 mb-2 text-destructive opacity-80" />
          <p className="text-sm font-medium">{tk("couldnTLoadCuration_BDxj")}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {toUserMessage(error, tk("unknownError_5f2a"))}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RotateCcw className={`size-4 ${isFetching ? "animate-spin" : ""}`} />
            {tk("retry_n1zY")}
          </Button>
        </div>
      )}

      {!isLoading && !isError && rows.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-md border border-dashed py-12 text-center text-muted-foreground">
          <ShieldCheck className="size-8 mb-2 opacity-50" />
          <p className="text-sm">{tk("noCurationRulesYet_Lb3B")}</p>
          <p className="text-xs">
            {tk("createOneToGate_zwF3")}
          </p>
        </div>
      )}

      {!isLoading && !isError && rows.length > 0 && (
        <div className="overflow-hidden rounded-md border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left">
              <tr>
                <th className="px-3 py-2 font-medium">{tk("type_Pet0")}</th>
                <th className="px-3 py-2 font-medium">{tk("pattern_H9qM")}</th>
                <th className="px-3 py-2 font-medium">{tk("scope_RlGj")}</th>
                <th className="px-3 py-2 font-medium">{tk("action_l8ia")}</th>
                <th className="px-3 py-2 font-medium">{tk("priority_iGyd")}</th>
                <th className="px-3 py-2 font-medium">{tk("enabled_3xdK")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const Icon = RULE_TYPE_ICONS[r.rule_type];
                const pt = ptById.get(r.id);
                const effectiveAction = pt
                  ? unknownLabel(pt.action, pt.raw_action)
                  : r.rule_type === "popularity"
                    ? popularityAction(r.config ?? {})
                    : r.action;
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-1.5">
                        <Icon className="size-4 text-muted-foreground" />
                        {RULE_TYPE_LABELS[r.rule_type]}
                        {pt && pt.problems.length > 0 && (
                          <Badge
                            variant="destructive"
                            title={[...pt.problems, INVALID_RULE_NOTE].join("; ")}
                          >
                            <AlertCircle className="size-3" />
                            {tk("invalid_VOB6")}
                            <span className="sr-only">
                              : {[...pt.problems, INVALID_RULE_NOTE].join("; ")}
                            </span>
                          </Badge>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {r.package_pattern}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className="capitalize">
                        {r.scope === "global"
                          ? "global"
                          : repoKey(r.staging_repo_id) ?? "repository"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2">
                      <Badge
                        variant={
                          effectiveAction === "block" ? "destructive" : "secondary"
                        }
                        className={pt?.action === "unknown" ? undefined : "capitalize"}
                      >
                        {effectiveAction}
                      </Badge>
                      {pt && (
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {tk("match_MmnX")}{" "}
                          {pt.match === "unknown"
                            ? unknownLabel(pt.match, pt.raw_match)
                            : PUBLISHER_MATCH_LABELS[pt.match]}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{r.priority}</td>
                    <td className="px-3 py-2">
                      {r.enabled ? (
                        <Badge variant="secondary">{tk("enabled_PqP5")}</Badge>
                      ) : (
                        <Badge variant="outline">{tk("disabled_B1lv")}</Badge>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={tk("editRule_q7Nx", { rule_type: r.rule_type, package_pattern: r.package_pattern })}
                          onClick={() => openEdit(r)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={tk("deleteRule_9hQa", { rule_type: r.rule_type, package_pattern: r.package_pattern })}
                          onClick={() => setDeleteTarget(r)}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>
                {editing ? "Edit curation rule" : "New curation rule"}
              </DialogTitle>
              <DialogDescription>
                {tk("rulesAreEvaluatedIn_Y91Y")}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4">
              {/* Rule type */}
              <div className="space-y-1.5">
                <Label htmlFor="cr-type">{tk("ruleType_sxm4")}</Label>
                <Select
                  value={form.rule_type}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, rule_type: v as RuleType }))
                  }
                >
                  <SelectTrigger id="cr-type" aria-label={tk("ruleType_sxm4")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RULE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {RULE_TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Common: scope + repo */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cr-scope">{tk("scope_RlGj")}</Label>
                  {editing ? (
                    <Input id="cr-scope" className="capitalize" value={form.scope} disabled />
                  ) : (
                    <Select
                      value={form.scope}
                      onValueChange={(v) =>
                        setForm((f) => ({
                          ...f,
                          scope: v as "repository" | "global",
                        }))
                      }
                    >
                      <SelectTrigger id="cr-scope" aria-label={tk("scope_RlGj")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="repository">{tk("repository_MSOG")}</SelectItem>
                        <SelectItem value="global">{tk("global_XxGE")}</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cr-repo">{tk("stagingRepository_mqxK")}</Label>
                  {editing ? (
                    <Input
                      id="cr-repo"
                      value={repoKey(editing.staging_repo_id) ?? ""}
                      disabled
                    />
                  ) : (
                    <Select
                      value={form.staging_repo_id}
                      onValueChange={(v) =>
                        setForm((f) => ({ ...f, staging_repo_id: v }))
                      }
                    >
                      <SelectTrigger
                        id="cr-repo"
                        aria-label={tk("stagingRepository_mqxK")}
                        disabled={form.scope === "global"}
                      >
                        <SelectValue placeholder={tk("selectARepository_Oke7")} />
                      </SelectTrigger>
                      <SelectContent>
                        {stagingRepos.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.key}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>

              {/* The update request has neither field (backend UpdateRuleRequest). */}
              {editing && (
                <p className="text-xs text-muted-foreground">
                  Scope and repository cannot be changed. Delete the rule and
                  create a new one instead.
                </p>
              )}

              {/* Common: pattern / version / arch */}
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cr-pattern">{tk("packagePattern_dwbm")}</Label>
                  <Input
                    id="cr-pattern"
                    value={form.package_pattern}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, package_pattern: e.target.value }))
                    }
                    placeholder="*"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cr-version">{tk("version_LaYA")}</Label>
                  <Input
                    id="cr-version"
                    value={form.version_constraint}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        version_constraint: e.target.value,
                      }))
                    }
                    placeholder="*"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cr-arch">{tk("architecture_sEC0")}</Label>
                  <Input
                    id="cr-arch"
                    value={form.architecture}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, architecture: e.target.value }))
                    }
                    placeholder="*"
                  />
                </div>
              </div>
              {condaVersionHelp(form, stagingRepos) && (
                <CondaVersionHelp global={form.scope === "global"} />
              )}

              {/* Action (pattern rules only; typed rules use their config
                  action) + priority */}
              <div className="grid grid-cols-2 gap-3">
                {form.rule_type === "pattern" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="cr-action">{tk("action_l8ia")}</Label>
                    <Select
                      value={form.action}
                      onValueChange={(v) =>
                        setForm((f) => ({ ...f, action: v }))
                      }
                    >
                      <SelectTrigger id="cr-action" aria-label={tk("action_l8ia")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RULE_ACTIONS.map((a) => (
                          <SelectItem key={a} value={a} className="capitalize">
                            {a}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="cr-priority">{tk("priority_iGyd")}</Label>
                  <Input
                    id="cr-priority"
                    type="number"
                    min={0}
                    value={form.priority ?? ""}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        priority: numField(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              {/* Engine-specific config sub-form */}
              {form.rule_type === "publisher_trust" && (
                <div className="space-y-4 rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {tk("publisherTrustConfiguration_c4l6")}
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="cr-pt-publishers">
                      {tk("trustedPublishersOnePer_ROdu")}
                    </Label>
                    <Textarea
                      id="cr-pt-publishers"
                      value={form.trusted_publishers}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          trusted_publishers: e.target.value,
                        }))
                      }
                      placeholder={"NumFOCUS\nMicrosoft"}
                      rows={3}
                    />
                    <p className="text-xs text-muted-foreground">
                      {tk("comparedExactlyIgnoringCase_c8vR")}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cr-pt-match">{tk("match_AzUg")}</Label>
                    <Select
                      value={form.pt_match}
                      onValueChange={(v) =>
                        setForm((f) => ({ ...f, pt_match: v }))
                      }
                    >
                      <SelectTrigger id="cr-pt-match" aria-label={tk("match_AzUg")}>
                        <SelectValue placeholder={tk("chooseAMatchMode_pwDu")} />
                      </SelectTrigger>
                      <SelectContent>
                        {PUBLISHER_MATCHES.map((m) => (
                          <SelectItem key={m} value={m}>
                            {PUBLISHER_MATCH_LABELS[m]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {editingPt?.match === "unknown" && form.pt_match === "" && (
                      <p role="alert" className="text-xs text-destructive">
                        {tk("storedValueIsNot_fCb7", { raw_match: editingPt.raw_match })}
                      </p>
                    )}
                    {(PUBLISHER_MATCHES as readonly string[]).includes(
                      form.pt_match,
                    ) && (
                      <p className="text-xs text-muted-foreground">
                        {PUBLISHER_MATCH_HELP[form.pt_match as PublisherMatch]}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cr-pt-action">{tk("publisherAction_cYH6")}</Label>
                    <Select
                      value={form.pt_action}
                      onValueChange={(v) =>
                        setForm((f) => ({ ...f, pt_action: v }))
                      }
                    >
                      <SelectTrigger
                        id="cr-pt-action"
                        aria-label={tk("publisherAction_cYH6")}
                      >
                        <SelectValue placeholder={tk("chooseAnAction_6CMj")} />
                      </SelectTrigger>
                      <SelectContent>
                        {PUBLISHER_TRUST_ACTIONS.map((a) => (
                          <SelectItem key={a} value={a} className="capitalize">
                            {a}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {editingPt?.action === "unknown" && form.pt_action === "" && (
                      <p role="alert" className="text-xs text-destructive">
                        {tk("storedValueIsNot_nde3", { raw_action: editingPt.raw_action })}
                      </p>
                    )}
                    {(PUBLISHER_TRUST_ACTIONS as readonly string[]).includes(
                      form.pt_action,
                    ) && (
                      <p className="text-xs text-muted-foreground">
                        {
                          PUBLISHER_ACTION_HELP[
                            form.pt_action as PublisherTrustAction
                          ]
                        }
                      </p>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {tk("appliesToPypiNpm_ENfd")}
                  </p>
                </div>
              )}

              {form.rule_type === "popularity" && (
                <div className="space-y-4 rounded-md border p-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {tk("popularityConfiguration_UnGc")}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="cr-pop-min">{tk("minDownloads_3sUv")}</Label>
                      <Input
                        id="cr-pop-min"
                        type="number"
                        min={0}
                        value={form.min_downloads ?? ""}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            min_downloads: numField(e.target.value),
                          }))
                        }
                        placeholder="e.g. 1000"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cr-pop-action">{tk("flaggedAction_XKEb")}</Label>
                      <Select
                        value={form.pop_action}
                        onValueChange={(v) =>
                          setForm((f) => ({ ...f, pop_action: v }))
                        }
                      >
                        <SelectTrigger
                          id="cr-pop-action"
                          aria-label={tk("flaggedAction_XKEb")}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(["flag", "block"] as const).map((a) => (
                            <SelectItem
                              key={a}
                              value={a}
                              className="capitalize"
                            >
                              {a}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {form.pop_action === "block" && (
                    <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                      <div className="space-y-0.5">
                        <Label htmlFor="cr-pop-block-unknown">
                          {tk("blockWhenTheDownload_PtGr")}
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          {tk("aNewOrUnlisted_iiVB")}
                        </p>
                      </div>
                      <Switch
                        id="cr-pop-block-unknown"
                        checked={form.block_unknown}
                        onCheckedChange={(v) =>
                          setForm((f) => ({ ...f, block_unknown: v }))
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between rounded-md border p-3">
                    <Label htmlFor="cr-pop-typo">{tk("typoSquatCheck_KIsE")}</Label>
                    <Switch
                      id="cr-pop-typo"
                      checked={form.typosquat_check}
                      onCheckedChange={(v) =>
                        setForm((f) => ({ ...f, typosquat_check: v }))
                      }
                    />
                  </div>

                  {form.typosquat_check && (
                    <div className="space-y-4 border-l-2 pl-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="cr-pop-distance">
                          {tk("maxEditDistance_n2Jk")}
                        </Label>
                        <Input
                          id="cr-pop-distance"
                          type="number"
                          min={1}
                          max={2}
                          value={form.max_distance}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              max_distance: clampDistance(
                                numField(e.target.value),
                              ),
                            }))
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between rounded-md border p-3">
                        <Label htmlFor="cr-pop-homoglyph">
                          {tk("homoglyphCheck_O7VM")}
                        </Label>
                        <Switch
                          id="cr-pop-homoglyph"
                          checked={form.homoglyph_check}
                          onCheckedChange={(v) =>
                            setForm((f) => ({ ...f, homoglyph_check: v }))
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between rounded-md border p-3">
                        <Label htmlFor="cr-pop-affix">{tk("affixCheck_21Ob")}</Label>
                        <Switch
                          id="cr-pop-affix"
                          checked={form.affix_check}
                          onCheckedChange={(v) =>
                            setForm((f) => ({ ...f, affix_check: v }))
                          }
                        />
                      </div>
                      {form.affix_check && (
                        <div className="space-y-1.5">
                          <Label htmlFor="cr-pop-affix-max">
                            {tk("affixMaxDownloads_OqmE")}
                          </Label>
                          <Input
                            id="cr-pop-affix-max"
                            type="number"
                            min={0}
                            value={form.affix_max_downloads ?? ""}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                affix_max_downloads: numField(e.target.value),
                              }))
                            }
                          />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                        <div className="space-y-0.5">
                          <Label htmlFor="cr-pop-block-typo">
                            {tk("blockTyposquatMatchesInstead_5mYq")}
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            {tk("blocksWhateverTheFlagged_3M2g")}
                          </p>
                        </div>
                        <Switch
                          id="cr-pop-block-typo"
                          checked={form.block_typosquat}
                          onCheckedChange={(v) =>
                            setForm((f) => ({ ...f, block_typosquat: v }))
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                        <div className="space-y-0.5">
                          <Label htmlFor="cr-pop-downloads">
                            {tk("alsoCheckRemoteAnd_WHoi")}
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            {tk("runsTheNameChecks_25tJ")}
                          </p>
                        </div>
                        <Switch
                          id="cr-pop-downloads"
                          checked={form.download_name_checks}
                          onCheckedChange={(v) =>
                            setForm((f) => ({ ...f, download_name_checks: v }))
                          }
                        />
                      </div>
                      {showsAsciiLookalikes(form) && (
                        <div className="space-y-1.5">
                          <Label htmlFor="cr-pop-ascii">
                            {tk("allAsciiLookalikesOn_VPS4")}
                          </Label>
                          <Select
                            value={form.ascii_lookalikes}
                            onValueChange={(v) =>
                              setForm((f) => ({
                                ...f,
                                ascii_lookalikes: v as AsciiLookalikes,
                              }))
                            }
                          >
                            <SelectTrigger
                              id="cr-pop-ascii"
                              aria-label={tk("allAsciiLookalikesOn_VPS4")}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="block">{tk("block_gt0s")}</SelectItem>
                              <SelectItem value="flag">{tk("flag_p3RA")}</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-xs text-muted-foreground">
                            A name such as <code>c1ick</code> for{" "}
                            <code>click</code>. A lookalike with a non-ASCII
                            character is blocked either way. Needs backend
                            1.13.0.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="cr-pop-packages">
                      Popular packages (optional; one per line or comma-separated)
                    </Label>
                    <Textarea
                      id="cr-pop-packages"
                      value={form.popular_packages}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          popular_packages: e.target.value,
                        }))
                      }
                      placeholder={"react\nlodash\nexpress"}
                      rows={2}
                    />
                  </div>
                </div>
              )}

              {/* Common: reason + enabled */}
              <div className="space-y-1.5">
                <Label htmlFor="cr-reason">{tk("reason_8hnM")}</Label>
                <Input
                  id="cr-reason"
                  value={form.reason}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, reason: e.target.value }))
                  }
                  placeholder={tk("whyThisRuleExists_zLrm")}
                />
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="cr-enabled">{tk("enabled_3xdK")}</Label>
                <Switch
                  id="cr-enabled"
                  checked={form.enabled}
                  onCheckedChange={(v) =>
                    setForm((f) => ({ ...f, enabled: v }))
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDialogOpen(false)}
              >
                {tk("cancel_d9SE")}
              </Button>
              <Button type="submit" disabled={!canSave}>
                {saveMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                {editing ? "Save" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={tk("deleteCurationRule_mCNl")}
        description={`This ${
          deleteTarget?.rule_type ?? ""
        } rule will be permanently deleted. The curation queue stops applying it.`}
        confirmText={tk("delete_9v2S")}
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}

export default CurationRulesManager;
