import "dotenv/config";
import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";
import { buildAgent } from "./agent/agent.js";
import { runAgent } from "./agent/run.js";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run ask -- "your question"');
  process.exit(2);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY is not set (copy .env.example to .env).");
  process.exit(2);
}

const trace = await runAgent(buildAgent(), question);
for (const [i, call] of trace.toolCalls.entries()) {
  console.log(`tool ${i + 1}: ${call.name}(${JSON.stringify(call.args)})`);
}
console.log(`steps: ${trace.steps}, tool calls: ${trace.toolCalls.length}\n`);
console.log(trace.answer);
if (process.env.LANGSMITH_TRACING === "true") {
  console.log(`\nTrace sent to LangSmith project "${process.env.LANGSMITH_PROJECT ?? "default"}".`);
}
await awaitAllCallbacks(); // flush trace uploads before the process exits
