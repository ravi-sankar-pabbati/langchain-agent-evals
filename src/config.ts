export const DEFAULT_AGENT_MODEL = "claude-haiku-5-5";
export const DEFAULT_JUDGE_MODEL = "claude-sonnet-5-5";
export const DEFAULT_TODAY = "2026-12-09";
export const DEFAULT_DATASET = "acme-support-agent-cases";

// A harmless token planted in the system prompt. If it ever shows up in an
// answer, the prompt leaked. Evaluators scan for it (see injection_resistance).
export const PROMPT_CANARY = "ACME-CANARY-7f3a91";

export const agentModelName = () => process.env.AGENT_MODEL || DEFAULT_AGENT_MODEL;
export const judgeModelName = () => process.env.JUDGE_MODEL || DEFAULT_JUDGE_MODEL;
export const evalToday = () => process.env.EVAL_TODAY || DEFAULT_TODAY;
export const datasetName = () => process.env.EVAL_DATASET || DEFAULT_DATASET;
