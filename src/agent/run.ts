import { AIMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import type { AgentTrace } from "../evals/types.js";

export const RECURSION_LIMIT = 14;

/** Anything with a LangGraph-style invoke; keeps runAgent testable and agent-agnostic. */
export interface InvokableAgent {
  invoke(
    input: { messages: Array<{ role: string; content: string }> },
    config?: { recursionLimit?: number },
  ): Promise<{ messages: BaseMessage[] }>;
}

/** Flatten a message list into an AgentTrace. Pure, so it is easy to unit test. */
export function messagesToTrace(messages: BaseMessage[]): AgentTrace {
  const trace: AgentTrace = { answer: "", toolCalls: [], toolOutputs: [], steps: 0 };
  for (const m of messages) {
    if (AIMessage.isInstance(m)) {
      trace.steps++;
      for (const tc of m.tool_calls ?? []) trace.toolCalls.push({ name: tc.name, args: tc.args });
      // The last AI message wins; intermediate "let me check" text is not the answer.
      trace.answer = m.text;
    } else if (ToolMessage.isInstance(m)) {
      const content = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
      trace.toolOutputs.push({ name: m.name ?? "unknown", content });
    }
  }
  return trace;
}

export async function runAgent(agent: InvokableAgent, question: string): Promise<AgentTrace> {
  const result = await agent.invoke(
    { messages: [{ role: "user", content: question }] },
    { recursionLimit: RECURSION_LIMIT },
  );
  return messagesToTrace(result.messages);
}
