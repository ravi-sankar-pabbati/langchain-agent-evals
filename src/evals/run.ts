import "dotenv/config";
import { parseArgs } from "node:util";
import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";
import { datasetName } from "../config.js";
import { syncDataset } from "./dataset.js";
import { printSummary, runExperiment } from "./experiment.js";

const { values } = parseArgs({
  options: {
    limit: { type: "string" },
    category: { type: "string" },
    prefix: { type: "string" },
  },
});

const missing = ["ANTHROPIC_API_KEY", "LANGSMITH_API_KEY"].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing ${missing.join(", ")}. Copy .env.example to .env and fill them in.`);
  process.exit(2);
}

const limit = values.limit === undefined ? undefined : Number(values.limit);
if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
  console.error("--limit must be a positive integer");
  process.exit(2);
}

const sync = await syncDataset();
console.log(
  `Dataset "${datasetName()}": ${sync.created.length} created, ${sync.updated.length} updated, ${sync.unchanged.length} unchanged` +
    (sync.orphaned.length ? `, ${sync.orphaned.length} orphaned (${sync.orphaned.join(", ")})` : ""),
);

const summary = await runExperiment({ limit, category: values.category, prefix: values.prefix });
printSummary(summary);
await awaitAllCallbacks();
process.exit(summary.passed ? 0 : 1);
