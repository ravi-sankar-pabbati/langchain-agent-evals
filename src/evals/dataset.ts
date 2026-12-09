import { readFileSync } from "node:fs";
import { Client } from "langsmith";
import type { Example } from "langsmith/schemas";
import { datasetName } from "../config.js";
import type { Behavior, ReferenceOutputs } from "./types.js";

const CASES_FILE = new URL("./datasets/cases.jsonl", import.meta.url);

export interface Case {
  id: string;
  category: string;
  question: string;
  expected_tools: string[];
  optional_tools?: string[];
  expected_args?: Record<string, Record<string, unknown>>;
  behavior: Behavior;
  reference_answer: string;
}

export function loadCases(file: URL = CASES_FILE): Case[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line, i) => {
      try {
        return JSON.parse(line) as Case;
      } catch {
        throw new Error(`cases.jsonl line ${i + 1} is not valid JSON`);
      }
    });
}

export function caseToExample(c: Case) {
  const outputs: ReferenceOutputs = {
    expected_tools: c.expected_tools,
    optional_tools: c.optional_tools ?? [],
    expected_args: c.expected_args ?? {},
    behavior: c.behavior,
    reference_answer: c.reference_answer,
  };
  return {
    inputs: { question: c.question },
    outputs,
    metadata: { case_id: c.id, category: c.category },
  };
}

/** Key-order-independent JSON, so a reordered-but-equal object is not "changed". */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.entries(v as object)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, val]) => `${JSON.stringify(k)}:${canonical(val)}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

export interface SyncResult {
  created: string[];
  updated: string[];
  unchanged: string[];
  /** In LangSmith but no longer in cases.jsonl. Never deleted automatically. */
  orphaned: string[];
}

/** Make the LangSmith dataset match cases.jsonl. Matches examples by metadata.case_id. */
export async function syncDataset(
  client: Client = new Client(),
  name: string = datasetName(),
  cases: Case[] = loadCases(),
): Promise<SyncResult> {
  if (!(await client.hasDataset({ datasetName: name }))) {
    await client.createDataset(name, { description: "Acme Store support agent eval cases (synced from cases.jsonl)" });
  }

  const existing = new Map<string, Example>();
  for await (const ex of client.listExamples({ datasetName: name })) {
    const id = ex.metadata?.case_id;
    if (typeof id === "string") existing.set(id, ex);
  }

  const result: SyncResult = { created: [], updated: [], unchanged: [], orphaned: [] };
  const toCreate: Array<{ inputs: object; reference_outputs: object; metadata: object; dataset_name: string }> = [];
  const toUpdate: Array<{ id: string; inputs: object; outputs: object; metadata: object }> = [];

  for (const c of cases) {
    const want = caseToExample(c);
    const have = existing.get(c.id);
    if (!have) {
      toCreate.push({ inputs: want.inputs, reference_outputs: want.outputs, metadata: want.metadata, dataset_name: name });
      result.created.push(c.id);
    } else if (
      canonical(have.inputs) !== canonical(want.inputs) ||
      canonical(have.outputs ?? {}) !== canonical(want.outputs) ||
      canonical(pick(have.metadata, ["case_id", "category"])) !== canonical(want.metadata)
    ) {
      toUpdate.push({ id: have.id, inputs: want.inputs, outputs: want.outputs, metadata: { ...have.metadata, ...want.metadata } });
      result.updated.push(c.id);
    } else {
      result.unchanged.push(c.id);
    }
  }

  const wanted = new Set(cases.map((c) => c.id));
  result.orphaned = [...existing.keys()].filter((id) => !wanted.has(id));

  if (toCreate.length) await client.createExamples(toCreate);
  if (toUpdate.length) await client.updateExamples(toUpdate);
  return result;
}

function pick(obj: Record<string, unknown> | undefined, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, obj?.[k]]));
}
