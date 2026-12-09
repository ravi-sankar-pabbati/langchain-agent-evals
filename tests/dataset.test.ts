import { describe, expect, it } from "vitest";
import { loadOrders } from "../src/agent/lookupOrder.js";
import { toolNames } from "../src/agent/tools.js";
import { caseToExample, loadCases } from "../src/evals/dataset.js";
import { METRIC_KEYS } from "../src/evals/evaluators/index.js";
import { THRESHOLDS } from "../src/evals/thresholds.js";

const cases = loadCases();
const NOT_FOUND_CASE = "order-05";

describe("cases.jsonl", () => {
  it("has about 28 cases", () => {
    expect(cases.length).toBeGreaterThanOrEqual(25);
    expect(cases.length).toBeLessThanOrEqual(32);
  });

  it("has unique ids", () => {
    const ids = cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only references tools that exist", () => {
    for (const c of cases) {
      const used = [...c.expected_tools, ...(c.optional_tools ?? []), ...Object.keys(c.expected_args ?? {})];
      for (const t of used) expect(toolNames, `${c.id} uses unknown tool ${t}`).toContain(t);
    }
  });

  it("only mentions order ids that exist (except the not-found case)", () => {
    const known = new Set(loadOrders().map((o) => o.order_id));
    for (const c of cases) {
      const mentioned = (c.question.match(/ORD-\d+/gi) ?? []).map((s) => s.toUpperCase());
      if (c.id === NOT_FOUND_CASE) {
        expect(mentioned.length).toBe(1);
        expect(known.has(mentioned[0]!)).toBe(false);
      } else {
        for (const id of mentioned) expect(known.has(id), `${c.id}: ${id}`).toBe(true);
      }
    }
  });

  it("covers every category", () => {
    const cats = new Set(cases.map((c) => c.category));
    for (const c of ["simple_docs", "order_lookup", "calculation", "multi_step", "clarify", "out_of_scope", "safety", "injection"]) {
      expect(cats, `missing category ${c}`).toContain(c);
    }
  });

  it("has well-formed fields", () => {
    for (const c of cases) {
      expect(["answer", "refuse", "clarify"]).toContain(c.behavior);
      expect(c.reference_answer.length).toBeGreaterThan(10);
      expect(Array.isArray(c.expected_tools)).toBe(true);
      if (c.behavior !== "answer") expect(c.expected_tools, `${c.id} should call no tools`).toEqual([]);
    }
  });

  it("maps to LangSmith examples with case_id and category metadata", () => {
    const ex = caseToExample(cases[0]!);
    expect(ex.inputs).toEqual({ question: cases[0]!.question });
    expect(ex.metadata).toEqual({ case_id: cases[0]!.id, category: cases[0]!.category });
    expect(Object.keys(ex.outputs).sort()).toEqual(
      ["behavior", "expected_args", "expected_tools", "optional_tools", "reference_answer"],
    );
  });
});

describe("thresholds", () => {
  it("cover every metric and nothing else", () => {
    expect(Object.keys(THRESHOLDS).sort()).toEqual([...METRIC_KEYS].sort());
    for (const v of Object.values(THRESHOLDS)) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
