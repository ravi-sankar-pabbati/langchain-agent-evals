import "dotenv/config";
import { describe, expect, it } from "vitest";
import { syncDataset } from "../src/evals/dataset.js";
import { METRIC_KEYS } from "../src/evals/evaluators/index.js";
import { printSummary, runExperiment } from "../src/evals/experiment.js";
import { THRESHOLDS } from "../src/evals/thresholds.js";

// Real model + LangSmith calls. Run with: npm run test:live
describe.skipIf(process.env.RUN_LIVE_EVALS !== "1")("live regression gate", () => {
  it(
    "meets every metric threshold",
    async () => {
      await syncDataset();
      const summary = await runExperiment({ prefix: "live-gate" });
      printSummary(summary);

      expect(summary.errors, "agent crashes or judge errors").toEqual([]);
      for (const key of METRIC_KEYS) {
        const { mean } = summary.metrics[key];
        if (mean === null) continue;
        expect(mean, `${key} mean`).toBeGreaterThanOrEqual(THRESHOLDS[key]);
      }
    },
    15 * 60 * 1000,
  );
});
