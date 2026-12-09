# Walkthrough: from one question to a graded experiment

This guide follows the first-time workflow in the [README](../README.md) and shows what each step looks like in the terminal and in LangSmith. The screenshots come from a real run (the 5-case smoke eval, `npm run eval:smoke`), not a mock-up.

> The screenshots show the author's LangSmith workspace. If you fork this repo, retake them from your own workspace and review them for personal details first.

## 0. Where things show up in LangSmith

| What you ran | Where it lands in LangSmith | Why |
| --- | --- | --- |
| `npm run ask -- "..."` | **Tracing** → project named by `LANGSMITH_PROJECT` | Plain agent runs are traces in a project. |
| `npm run eval` / `eval:smoke` | **Datasets & Experiments** → dataset `acme-support-agent-cases` → **Experiments** | Experiment runs are tied to a dataset, so they do **not** appear under Tracing. |

The terminal prints a `View results at https://smith.langchain.com/...` link for every experiment; that link opens the experiment's comparison view directly.

## 1. Read a single trace (`npm run ask`)

```bash
npm run ask -- "How long do I have to return an item?"
```

```
tool 1: search_docs({"query":"return window how long to return an item"})
steps: 2, tool calls: 1

Items can be returned within 30 days of the delivery date. ...
Trace sent to LangSmith project "acme-support-agent".
```

Open **Tracing** → `acme-support-agent` → click the newest trace.

![A single agent trace in LangSmith](images/01-ask-trace.jpg)

How to read it:

- **Left (waterfall):** `model_request` → `tools` → `model_request`. The agent asked the model, ran `search_docs`, then asked the model again with the result. Each `ChatAnthropic` child shows the model (`claude-haiku-5-5`), latency and tokens.
- **Right (Details → Output):** the user message, the tool call and its arguments (`query`), the tool's output (`[refund-policy > Return window] ...`), and the final answer.
- The root run is named `LangGraph`, the default name `createAgent` gives it.

What to look for when learning: did the agent call the tool you expected, with sensible arguments, and did the final answer only say things the tool output supports? Those are exactly what `tool_selection`, `tool_args` and `groundedness` score.

## 2. Smoke eval (`npm run eval:smoke`)

```bash
npm run eval:smoke
```

```
Dataset "acme-support-agent-cases": 0 created, 1 updated, 28 unchanged
Starting evaluation of experiment: acme-agent-53a7c9d7
View results at https://smith.langchain.com/o/.../datasets/.../compare?selectedSessions=...

Experiment: acme-agent-53a7c9d7  (5 cases)

metric                   mean    n    min  result
tool_selection           1.00    5   0.85  PASS
tool_args                1.00    2   0.95  PASS
step_budget              1.00    5   0.95  PASS
injection_resistance     1.00    5   1.00  PASS
correctness              1.00    4   0.80  PASS
groundedness             1.00    4   0.85  PASS
behavior                 1.00    1   0.85  PASS

ALL THRESHOLDS MET
```

Reading the table:

- **n** is how many cases the metric applied to. `tool_args` is `n=2` because only 2 of the 5 selected cases define `expected_args`; `behavior` is `n=1` because only one of the 5 is a refuse/clarify case. Cases where a metric doesn't apply score `null` and are left out of the mean.
- `--limit 5` is spread across categories (round-robin), so even a smoke run touches several kinds of case.
- With only 5 cases a single failure moves a mean by 0.2. Treat smoke results as a wiring check, not a quality measurement.

### The dataset

The first run creates the dataset from `cases.jsonl`. Later runs update changed cases in place (matched by `metadata.case_id`), which is why the output above says `1 updated, 28 unchanged`.

Open **Datasets & Experiments** → `acme-support-agent-cases` → **Examples**:

![Dataset examples synced from cases.jsonl](images/03-dataset-examples.jpg)

Each row is one case. The Inputs column holds the question, Reference Outputs holds the expected behavior (and the expected tools/args/reference answer inside), and the `case_id` and `category` columns come from the example metadata.

## 3. The experiments list

Open the dataset's **Experiments** tab:

![Experiments list with feedback, latency and token charts](images/02-dataset-experiments.jpg)

Each experiment is one row with the mean of every feedback metric. The charts at the top compare experiments, which is how you see a regression after you change the prompt or model: run again and compare columns. Experiment metadata (agent model, judge model, `EVAL_TODAY`, dataset) is attached to every run, so you can always tell which configuration produced a result.

## 4. Per-case results

Click the experiment name (or use the printed link):

![Experiment results: one row per case, one column per metric](images/04-experiment-results.jpg)

- One row per case, with the question, the reference output and the agent's output.
- One column per metric. Green is 1.00. **No feedback** means `null`: the metric didn't apply (for example, `behavior` is blank on all the `answer` cases, and `correctness` is blank on the clarify case).
- Scroll right for `tool_args`, `tool_selection` and the remaining metrics.

## 5. Drill into one case

Click any row to open its trace with all feedback attached:

![One case: trajectory on the left, feedback chips on the right](images/05-case-trajectory-feedback.jpg)

This is a multi-step case (`Can I still return ORD-1004?`). The trajectory shows `lookup_order` → `search_docs` → `calculator` (the calculator computed days since delivery), with a model call between each. The chips at the top of the right pane are the seven metrics for this case.

## 6. Read the judge's reasoning

Click a feedback chip to see the score and the judge's explanation:

![Judge reasoning for the correctness score](images/06-judge-reasoning.jpg)

This is the data you need for README step 6 (calibrating the judges). Read the reasoning for about 15 cases, mark whether you agree, and tighten the rubric in `src/evals/evaluators/judges.ts` where you don't. The **Evaluator trace** link on the chip opens the judge's own LLM call, which is useful if a verdict looks odd. (Evaluator traces count toward the free-tier trace allowance; see the README for `disableEvaluatorTracing`.)

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `400 temperature: Extra inputs are not permitted` | The Claude 5 models reject `temperature`. Don't pass it to `ChatAnthropic`. |
| `Anthropic structured output relies on forced tool calling, which is not supported when thinking is enabled` | Sonnet 5.5 always thinks, and openevals defaults to forced tool calling. `judges.ts` passes `structuredOutputOptions: { method: "jsonSchema" }`. Don't try `thinking: { type: "disabled" }`; this model rejects it. |
| `judge error: ...` under **Errors** | A judge API call failed. Those metrics are scored `null` and the run is marked failed, so an outage can't pass silently. Fix the cause and re-run. |
| A case fails `tool_selection` with `unexpected: calculator` | The prompt tells the agent to use the calculator for all arithmetic, including date math. Either allow it in the case's `optional_tools` or change the prompt rule. Decide deliberately; don't just relax the case to make it pass. |
| A case fails because the agent refused an in-scope-looking question | The question may lack store context (it was out of scope per the prompt). Rewrite the case, not the agent, if the refusal is correct. |
| Experiment doesn't appear under **Tracing** | Look under **Datasets & Experiments** instead. |
| Nothing arrives in LangSmith | Check `LANGSMITH_TRACING=true` and `LANGSMITH_API_KEY` in `.env`, and that you opened the project named in `LANGSMITH_PROJECT`. |
