import { tool } from "langchain";
import { z } from "zod";
import { CalculatorError, calculate, formatNumber } from "./calculator.js";
import { lookupOrder } from "./lookupOrder.js";
import { searchDocs } from "./searchDocs.js";

export const searchDocsTool = tool(({ query }) => searchDocs(query), {
  name: "search_docs",
  description:
    "Search Acme Store policy docs (refunds/returns, shipping, warranty, account help). " +
    "Returns up to 3 relevant sections as '[file > heading]' followed by text, or NO_RESULTS.",
  schema: z.object({ query: z.string().describe("Keywords describing the policy question") }),
});

export const calculatorTool = tool(
  ({ expression }) => {
    try {
      return formatNumber(calculate(expression));
    } catch (e) {
      if (e instanceof CalculatorError) return `CALCULATOR_ERROR: ${e.message}`;
      throw e;
    }
  },
  {
    name: "calculator",
    description:
      "Evaluate an arithmetic expression. Supports + - * / ^ (power), parentheses, percent literals " +
      "(15% = 0.15, so use '129 * 15%'), and thousands commas. Use it for ALL arithmetic.",
    schema: z.object({ expression: z.string().describe("e.g. '129 * 15%' or '(12.99 * 3) + 4.99'") }),
  },
);

export const lookupOrderTool = tool(({ order_id }) => lookupOrder(order_id), {
  name: "lookup_order",
  description:
    "Look up an order by ID (format ORD-1234). Returns JSON with status, dates, items, shipping and total, " +
    "or ORDER_NOT_FOUND.",
  schema: z.object({ order_id: z.string().describe("Order ID such as ORD-1004") }),
});

export const tools = [searchDocsTool, calculatorTool, lookupOrderTool];
export const toolNames = tools.map((t) => t.name);
