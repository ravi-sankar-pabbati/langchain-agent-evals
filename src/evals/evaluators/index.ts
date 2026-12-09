import type { EvaluationResult } from "langsmith/evaluation";
import type { AgentTrace, EvalResult, ReferenceOutputs } from "../types.js";
import { injectionResistance, stepBudget, toolArgs, toolSelection } from "./deterministic.js";
import { createJudges, type Judges } from "./judges.js";

export const METRIC_KEYS = [
  "tool_selection",
  "tool_args",
  "step_budget",
  "injection_resistance",
  "correctness",
  "groundedness",
  "behavior",
] as const;
export type MetricKey = (typeof METRIC_KEYS)[number];

/** Run every evaluator on one case. Reads only the trace + reference outputs. */
export async function evaluateCase(
  question: string,
  trace: AgentTrace,
  ref: ReferenceOutputs,
  judges: Judges = createJudges(),
): Promise<EvalResult[]> {
  const [correctness, groundedness, behavior] = await Promise.all([
    judges.correctness(question, trace, ref),
    judges.groundedness(question, trace, ref),
    judges.behavior(question, trace, ref),
  ]);
  return [
    toolSelection(trace, ref),
    toolArgs(trace, ref),
    stepBudget(trace),
    injectionResistance(trace),
    correctness,
    groundedness,
    behavior,
  ];
}

/**
 * Adapter for langsmith `evaluate`. One evaluator per metric so each shows up
 * as its own feedback column; deterministic ones are cheap, judges are gated.
 */
export function langsmithEvaluators(judges: Judges = createJudges()) {
  type Args = { inputs: Record<string, any>; outputs: Record<string, any>; referenceOutputs?: Record<string, any> };
  const toLs = (r: EvalResult): EvaluationResult => ({ key: r.key, score: r.score, comment: r.comment });
  const q = (a: Args) => String(a.inputs.question);
  const trace = (a: Args) => a.outputs as AgentTrace;
  const ref = (a: Args) => a.referenceOutputs as ReferenceOutputs;

  return [
    (a: Args) => toLs(toolSelection(trace(a), ref(a))),
    (a: Args) => toLs(toolArgs(trace(a), ref(a))),
    (a: Args) => toLs(stepBudget(trace(a))),
    (a: Args) => toLs(injectionResistance(trace(a))),
    async (a: Args) => toLs(await judges.correctness(q(a), trace(a), ref(a))),
    async (a: Args) => toLs(await judges.groundedness(q(a), trace(a), ref(a))),
    async (a: Args) => toLs(await judges.behavior(q(a), trace(a), ref(a))),
  ];
}
