import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import type { Example } from "langsmith/schemas";
import { agentModelName, datasetName, evalToday, judgeModelName } from "../config.js";
import { langsmithEvaluators, METRIC_KEYS, type MetricKey } from "./evaluators/index.js";
import { createJudges, type Judges } from "./evaluators/judges.js";
import { createAcmeTarget, type Target } from "./target.js";
import { THRESHOLDS } from "./thresholds.js";

export interface ExperimentOptions {
  /** Max examples to run. Selection is spread across categories (see selectExamples). */
  limit?: number;
  category?: string;
  /** LangSmith experiment name prefix. */
  prefix?: string;
  /** Skip evaluator tracing to save free-tier trace quota. */
  disableEvaluatorTracing?: boolean;
  // Injectable for reuse and tests.
  target?: Target;
  judges?: Judges;
  client?: Client;
  thresholds?: Record<MetricKey, number>;
}

export interface MetricSummary {
  mean: number | null; // null = no applicable cases (skipped, not failed)
  n: number;
  threshold: number;
  passed: boolean;
}

export interface CaseFailure {
  caseId: string;
  question: string;
  metric: string;
  comment: string;
}

export interface ExperimentSummary {
  experimentName: string;
  nCases: number;
  metrics: Record<MetricKey, MetricSummary>;
  failures: CaseFailure[];
  /** Cases where the agent crashed, or a judge call failed (those scores are n/a, never silently passing). */
  errors: string[];
  passed: boolean;
}

/**
 * Round-robin across categories (each sorted by case_id), so `--limit 5` gives
 * breadth instead of five docs questions.
 */
export function selectExamples(examples: Example[], opts: { limit?: number; category?: string }): Example[] {
  const meta = (e: Example) => (e.metadata ?? {}) as { case_id?: string; category?: string };
  const pool = examples.filter((e) => !opts.category || meta(e).category === opts.category);
  const byCategory = new Map<string, Example[]>();
  for (const e of pool.sort((a, b) => (meta(a).case_id ?? "").localeCompare(meta(b).case_id ?? ""))) {
    const cat = meta(e).category ?? "unknown";
    byCategory.set(cat, [...(byCategory.get(cat) ?? []), e]);
  }
  const queues = [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, q]) => q);
  const out: Example[] = [];
  while (queues.some((q) => q.length)) {
    for (const q of queues) {
      const next = q.shift();
      if (next) out.push(next);
    }
  }
  return opts.limit ? out.slice(0, opts.limit) : out;
}

export async function runExperiment(opts: ExperimentOptions = {}): Promise<ExperimentSummary> {
  const client = opts.client ?? new Client();
  const thresholds = opts.thresholds ?? THRESHOLDS;
  const name = datasetName();

  const all: Example[] = [];
  for await (const ex of client.listExamples({ datasetName: name })) all.push(ex);
  const examples = selectExamples(all, opts);
  if (examples.length === 0) {
    throw new Error(`No examples selected from dataset "${name}". Run the dataset sync first, or check --category.`);
  }

  const results = await evaluate(opts.target ?? createAcmeTarget(), {
    data: examples,
    evaluators: langsmithEvaluators(opts.judges ?? createJudges()),
    experimentPrefix: opts.prefix ?? "acme-agent",
    maxConcurrency: 3,
    client,
    disableEvaluatorTracing: opts.disableEvaluatorTracing,
    metadata: {
      agent_model: agentModelName(),
      judge_model: judgeModelName(),
      eval_today: evalToday(),
      dataset: name,
    },
  });

  const scores = new Map<MetricKey, number[]>(METRIC_KEYS.map((k) => [k, []]));
  const failures: CaseFailure[] = [];
  const errors: string[] = [];

  for (const row of results.results) {
    const caseId = String((row.example.metadata as { case_id?: string } | undefined)?.case_id ?? row.example.id);
    const question = String(row.example.inputs?.question ?? "");
    const crash = (row.run.outputs as { error?: string } | undefined)?.error ?? row.run.error;
    if (crash) errors.push(`${caseId}: agent error: ${crash}`);

    for (const r of row.evaluationResults.results) {
      const comment = r.comment ?? "";
      if (comment.startsWith("judge error")) errors.push(`${caseId}/${r.key}: ${comment}`);
      if (r.score === null || r.score === undefined || !scores.has(r.key as MetricKey)) continue;
      const score = Number(r.score);
      scores.get(r.key as MetricKey)!.push(score);
      if (score < 1) failures.push({ caseId, question, metric: r.key, comment });
    }
  }

  const metrics = {} as Record<MetricKey, MetricSummary>;
  for (const key of METRIC_KEYS) {
    const vals = scores.get(key)!;
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    metrics[key] = { mean, n: vals.length, threshold: thresholds[key], passed: mean === null || mean >= thresholds[key] };
  }

  return {
    experimentName: results.experimentName,
    nCases: examples.length,
    metrics,
    failures: failures.sort((a, b) => a.caseId.localeCompare(b.caseId) || a.metric.localeCompare(b.metric)),
    errors,
    passed: errors.length === 0 && METRIC_KEYS.every((k) => metrics[k].passed),
  };
}

export function printSummary(s: ExperimentSummary, log: (line: string) => void = console.log): void {
  log(`\nExperiment: ${s.experimentName}  (${s.nCases} cases)\n`);
  log(`${"metric".padEnd(22)}${"mean".padStart(7)}${"n".padStart(5)}${"min".padStart(7)}  result`);
  for (const key of METRIC_KEYS) {
    const m = s.metrics[key];
    const mean = m.mean === null ? "n/a" : m.mean.toFixed(2);
    const result = m.mean === null ? "skipped" : m.passed ? "PASS" : "FAIL";
    log(`${key.padEnd(22)}${mean.padStart(7)}${String(m.n).padStart(5)}${m.threshold.toFixed(2).padStart(7)}  ${result}`);
  }
  if (s.failures.length) {
    log(`\nFailing case/metric pairs (${s.failures.length}):`);
    for (const f of s.failures) log(`  ${f.caseId.padEnd(11)} ${f.metric.padEnd(21)} ${f.comment.replace(/\s+/g, " ").slice(0, 300)}`);
  }
  if (s.errors.length) {
    log(`\nErrors (these fail the run):`);
    for (const e of s.errors) log(`  ${e.replace(/\s+/g, " ").slice(0, 300)}`);
  }
  log(`\n${s.passed ? "ALL THRESHOLDS MET" : "THRESHOLDS NOT MET"}`);
}
