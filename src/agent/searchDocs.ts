import { readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";

const DOCS_DIR = new URL("../../docs/", import.meta.url);
const TOP_K = 3;

export interface Chunk {
  file: string;
  heading: string;
  text: string;
}

const STOP_WORDS = new Set(
  "a an and are as at be by can do does for from how i if in is it my of on or the to was what when where which will with you your me we us there".split(
    " ",
  ),
);

/** Lowercase words, stop words dropped, plural "s" stripped. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter((w) => !STOP_WORDS.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
}

export function loadChunks(dir: URL = DOCS_DIR): Chunk[] {
  const chunks: Chunk[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const raw = readFileSync(new URL(name, dir), "utf8");
    // Everything before the first "## " is the doc title; it is not a chunk.
    for (const section of raw.split(/^## /m).slice(1)) {
      const [heading = "", ...rest] = section.split("\n");
      chunks.push({ file: basename(name, ".md"), heading: heading.trim(), text: rest.join("\n").trim() });
    }
  }
  return chunks;
}

const K1 = 1.2;
const B = 0.75;
const TITLE_BOOST = 1.5;

/** BM25 over each chunk's body. Heading and file-name matches add a flat boost per matching term. */
export function rankChunks(query: string, chunks: Chunk[]): Array<{ chunk: Chunk; score: number }> {
  const terms = [...new Set(tokenize(query))];
  const docs = chunks.map((c) => ({
    chunk: c,
    body: tokenize(c.text),
    title: new Set(tokenize(`${c.heading} ${c.file}`)),
  }));
  const avgLen = docs.reduce((a, d) => a + d.body.length, 0) / Math.max(docs.length, 1);
  const idf = (term: string) => {
    const df = docs.filter((d) => d.body.includes(term) || d.title.has(term)).length;
    return Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
  };
  return docs
    .map((d) => {
      let score = 0;
      for (const term of terms) {
        const tf = d.body.filter((w) => w === term).length;
        const bm25 = (tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * d.body.length) / avgLen));
        score += idf(term) * (bm25 + (d.title.has(term) ? TITLE_BOOST : 0));
      }
      return { chunk: d.chunk, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
}

export function searchDocs(query: string, chunks: Chunk[] = loadChunks()): string {
  const top = rankChunks(query, chunks).slice(0, TOP_K);
  if (top.length === 0) return "NO_RESULTS";
  return top.map(({ chunk }) => `[${chunk.file} > ${chunk.heading}]\n${chunk.text}`).join("\n\n");
}
