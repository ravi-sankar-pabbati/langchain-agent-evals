import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { createAgent } from "langchain";
import { agentModelName, evalToday } from "../config.js";
import { buildSystemPrompt } from "./prompt.js";
import { tools } from "./tools.js";

export interface BuildAgentOptions {
  /** Inject a model (tests use fakeModel()); defaults to Claude Haiku. */
  model?: BaseChatModel;
  today?: string;
}

export function buildAgent(opts: BuildAgentOptions = {}) {
  const model = opts.model ?? new ChatAnthropic({ model: agentModelName() });
  return createAgent({
    model,
    tools,
    systemPrompt: buildSystemPrompt(opts.today ?? evalToday()),
  });
}
