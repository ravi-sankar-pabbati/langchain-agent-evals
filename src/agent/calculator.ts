// Safe arithmetic: recursive-descent parser, no eval().
//
//   expr    = term   (("+" | "-") term)*
//   term    = unary  (("*" | "/") unary)*
//   unary   = ("-" | "+") unary | power
//   power   = postfix ("^" unary)?        right-associative: 2^3^2 = 2^(3^2)
//   postfix = primary "%"?                percent literal: 15% = 0.15
//   primary = NUMBER | "(" expr ")"
//
// Thousands commas are accepted only in well-formed groups ("1,299.50").

export class CalculatorError extends Error {}

type Token = { type: "num"; value: number } | { type: "op"; value: string };

const NUMBER_RE = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|^\.\d+/;

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
    } else if ("+-*/^()%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
    } else if (/[\d.]/.test(ch)) {
      const m = NUMBER_RE.exec(src.slice(i));
      if (!m) throw new CalculatorError(`bad number at position ${i}`);
      tokens.push({ type: "num", value: Number(m[0].replaceAll(",", "")) });
      i += m[0].length;
    } else {
      throw new CalculatorError(`unexpected character "${ch}" at position ${i}`);
    }
  }
  return tokens;
}

export function calculate(expression: string): number {
  const tokens = tokenize(expression);
  if (tokens.length === 0) throw new CalculatorError("empty expression");
  let pos = 0;

  const peek = () => tokens[pos];
  const isOp = (v: string) => {
    const t = peek();
    return t?.type === "op" && t.value === v;
  };

  function expr(): number {
    let left = term();
    while (isOp("+") || isOp("-")) {
      const op = (tokens[pos++] as { value: string }).value;
      const right = term();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function term(): number {
    let left = unary();
    while (isOp("*") || isOp("/")) {
      const op = (tokens[pos++] as { value: string }).value;
      const right = unary();
      if (op === "/" && right === 0) throw new CalculatorError("division by zero");
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  function unary(): number {
    if (isOp("-")) {
      pos++;
      return -unary();
    }
    if (isOp("+")) {
      pos++;
      return unary();
    }
    return power();
  }

  function power(): number {
    const base = postfix();
    if (isOp("^")) {
      pos++;
      return Math.pow(base, unary());
    }
    return base;
  }

  function postfix(): number {
    const value = primary();
    if (isOp("%")) {
      pos++;
      return value / 100;
    }
    return value;
  }

  function primary(): number {
    const t = tokens[pos];
    if (!t) throw new CalculatorError("unexpected end of expression");
    if (t.type === "num") {
      pos++;
      return t.value;
    }
    if (t.value === "(") {
      pos++;
      const v = expr();
      if (!isOp(")")) throw new CalculatorError("missing closing parenthesis");
      pos++;
      return v;
    }
    throw new CalculatorError(`unexpected "${t.value}"`);
  }

  const result = expr();
  if (pos < tokens.length) {
    const t = tokens[pos]!;
    throw new CalculatorError(`unexpected "${t.value}"`);
  }
  if (!Number.isFinite(result)) throw new CalculatorError("result is not a finite number");
  return result;
}

/** Strips floating-point noise (0.1+0.2) without hiding real precision. */
export function formatNumber(n: number): string {
  return String(Number(n.toPrecision(12)));
}
