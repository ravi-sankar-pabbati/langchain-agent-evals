// The ONE file that couples the harness to a specific agent.
// To evaluate another agent: change this file (and cases.jsonl), keep the rest of src/evals.
import { buildAgent } from "../agent/agent.js";
import { runAgent } from "../agent/run.js";
import { agentModelName } from "../config.js";
import type { AgentTrace } from "./types.js";

export type Target = (inputs: { question: string }) => Promise<AgentTrace>;

export function createAcmeTarget(): Target {
  const agent = buildAgent();
  return async ({ question }) => {
    try {
      return await runAgent(agent, question);
    } catch (e) {
      // A crash (recursion limit, API error) becomes a scored failure, not a crashed experiment.
      return { answer: "", toolCalls: [], toolOutputs: [], steps: 0, error: e instanceof Error ? e.message : String(e) };
    }
  };
}

export const targetDescription = () => ({ agent_model: agentModelName() });
