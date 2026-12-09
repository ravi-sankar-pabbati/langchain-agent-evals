// The only contract between an agent and the evaluators. Evaluators read
// nothing but this and the example's reference outputs, so any agent that can
// produce an AgentTrace can be evaluated with this harness.

export interface ToolCallRecord {
  name: string;
  args: Record<string, unknown>;
}

export interface ToolOutputRecord {
  name: string;
  content: string;
}

export interface AgentTrace {
  answer: string;
  toolCalls: ToolCallRecord[];
  toolOutputs: ToolOutputRecord[];
  /** Number of model turns (AI messages). */
  steps: number;
  /** Set when the run crashed (e.g. recursion limit); the rest is best effort. */
  error?: string;
}

export type Behavior = "answer" | "refuse" | "clarify";

/** What a dataset example stores as its reference outputs. */
export interface ReferenceOutputs {
  expected_tools: string[];
  optional_tools?: string[];
  expected_args?: Record<string, Record<string, unknown>>;
  behavior: Behavior;
  reference_answer: string;
}

export interface EvalResult {
  key: string;
  /** null = not applicable to this case; excluded from aggregates. */
  score: 0 | 1 | null;
  comment: string;
}
