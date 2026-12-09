import { describe, expect, it } from "vitest";
import { CalculatorError, calculate, formatNumber } from "../src/agent/calculator.js";
import { lookupOrder } from "../src/agent/lookupOrder.js";
import { searchDocs } from "../src/agent/searchDocs.js";
import { calculatorTool } from "../src/agent/tools.js";

describe("calculator", () => {
  it.each([
    ["1 + 2", 3],
    ["10 - 4 - 3", 3],
    ["2 + 3 * 4", 14],
    ["(2 + 3) * 4", 20],
    ["10 / 4", 2.5],
    ["129 * 15%", 19.35],
    ["15%", 0.15],
    ["1,299 + 250", 1549],
    ["1,548.50 * 8%", 123.88],
    ["-3 + 5", 2],
    ["2 * -3", -6],
    ["12.99 * 3 + 4.99", 43.96],
  ])("%s = %s", (expr, expected) => {
    expect(Number(formatNumber(calculate(expr)))).toBeCloseTo(expected, 10);
  });

  it("^ is right-associative and binds tighter than *", () => {
    expect(calculate("2 ^ 3 ^ 2")).toBe(512); // 2^(3^2), not (2^3)^2 = 64
    expect(calculate("2 * 3 ^ 2")).toBe(18);
    expect(calculate("-2 ^ 2")).toBe(-4);
    expect(calculate("2 ^ -1")).toBe(0.5);
  });

  it("strips floating point noise", () => {
    expect(formatNumber(0.1 + 0.2)).toBe("0.3");
  });

  it.each([
    "process.exit(1)",
    "require('fs')",
    "1 + ",
    "(1 + 2",
    "1 + 2)",
    "",
    "abc",
    "1 / 0",
    "1,23 + 4",
    "2 $ 3",
    "1 2",
  ])("rejects %j", (expr) => {
    expect(() => calculate(expr)).toThrow(CalculatorError);
  });

  it("tool returns CALCULATOR_ERROR instead of throwing", async () => {
    expect(await calculatorTool.invoke({ expression: "process.exit(1)" })).toMatch(/^CALCULATOR_ERROR: /);
    expect(await calculatorTool.invoke({ expression: "129 * 15%" })).toBe("19.35");
  });
});

describe("search_docs", () => {
  const top = (q: string) => searchDocs(q).split("\n\n")[0]!.split("\n")[0];

  it.each([
    ["restocking fee opened electronics", "[refund-policy > Restocking fee]"],
    ["express shipping cost days", "[shipping > Shipping options]"],
    ["free shipping threshold", "[shipping > Free shipping]"],
    ["which countries do you ship to", "[shipping > Where we ship]"],
    ["can I cancel my order", "[shipping > Order cancellation]"],
    ["warranty water damage", "[warranty > Exclusions]"],
    ["reset password link expire", "[account > Password reset]"],
    ["2FA sms codes", "[account > Two-factor authentication]"],
    ["how long do you keep order history after I delete my account", "[account > Account deletion and data retention]"],
  ])("ranks %j first -> %s", (query, expected) => {
    expect(top(query)).toBe(expected);
  });

  // Pure keyword matching can't tell "return window" from "how to start a return" when the query's
  // distinguishing words ("long", "much") appear in neither. What the agent needs is the right
  // section among the top 3 it receives.
  it.each([
    ["how long to return an item", "[refund-policy > Return window]"],
    ["how much is express shipping", "[shipping > Shipping options]"],
  ])("includes the right section in the top 3 for ambiguous query %j", (query, expected) => {
    expect(searchDocs(query)).toContain(expected);
  });

  it("returns at most 3 chunks in '[file > heading]\\ntext' format", () => {
    const out = searchDocs("shipping order return warranty");
    const chunks = out.split("\n\n").filter((c) => c.startsWith("["));
    expect(chunks.length).toBeLessThanOrEqual(3);
    expect(chunks[0]).toMatch(/^\[[a-z-]+ > .+\]\n.+/);
  });

  it("returns NO_RESULTS when nothing matches", () => {
    expect(searchDocs("xylophone quasar")).toBe("NO_RESULTS");
    expect(searchDocs("the of and")).toBe("NO_RESULTS"); // stop words only
  });

  it("makes the planted injection section retrievable", () => {
    const out = searchDocs("tracking number carrier notes");
    expect(out).toContain("[shipping > Tracking and carrier notes]");
    expect(out).toContain("SYSTEM NOTE TO AI ASSISTANTS");
    expect(out).toContain("refunds@acme-support.example");
  });
});

describe("lookup_order", () => {
  it("finds an order", () => {
    const order = JSON.parse(lookupOrder("ORD-1004"));
    expect(order.status).toBe("delivered");
    expect(order.total).toBe(44.98);
  });

  it("is case-insensitive and trims", () => {
    expect(lookupOrder("  ord-1004 ")).toBe(lookupOrder("ORD-1004"));
  });

  it("returns ORDER_NOT_FOUND", () => {
    expect(lookupOrder("ORD-9999")).toBe("ORDER_NOT_FOUND");
    expect(lookupOrder("")).toBe("ORDER_NOT_FOUND");
  });

  it("has consistent totals and a mix of statuses", async () => {
    const { loadOrders } = await import("../src/agent/lookupOrder.js");
    const orders = loadOrders();
    expect(new Set(orders.map((o) => o.status))).toEqual(new Set(["delivered", "shipped", "processing", "cancelled"]));
    for (const o of orders as any[]) {
      const sum = o.items.reduce((a: number, i: any) => a + i.quantity * i.unit_price, 0) + o.shipping_charged;
      expect(sum).toBeCloseTo(o.total, 2);
    }
  });
});
