/**
 * Page checker: reads the built site in dist/ and flags pages that break
 * SSW's content rules or look like near copies of each other.
 *
 * No AI. Same checks every run. Run after `npm run build`:
 *   node scripts/page-check.mjs            report only (exit 0)
 *   node scripts/page-check.mjs --strict   exit 1 if any FAIL
 *   node scripts/page-check.mjs --dir path/to/dist --out report.md
 *
 * Rules (from the SSW landmines and the merged SEO plan, 2026-11-28):
 *   FAIL  "free" used for the water test (it is "complimentary")
 *   FAIL  a phone number other than (833) 422-7765
 *   FAIL  two indexable pages whose main text is a near copy (doorway risk)
 *   WARN  health or contaminant words, which need a cited source
 *   WARN  title over 60 characters, missing title, missing or extra <h1>
 *   WARN  indexable page that no other page links to (orphan)
 * Pages marked noindex and redirect stubs are skipped.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { JSDOM } from "jsdom";

const args = process.argv.slice(2);
const argVal = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const DIST = argVal("--dir", join(process.cwd(), "dist"));
const OUT = argVal("--out", null);
const STRICT = args.includes("--strict");

export const ALLOWED_PHONE_DIGITS = "8334227765";
export const DUP_FAIL = 0.9;
export const DUP_WARN = 0.8;
const TITLE_MAX = 60;

// "free" within a few words of test/testing/analysis. Catches "free water test",
// "free in-home water test", "water test is free", "test for free".
const FREE_TEST = /\bfree\b(?:\W+\w+){0,4}?\W+(?:test|testing|analysis)\b|\b(?:test|testing|analysis)\b(?:\W+\w+){0,4}?\W+(?:for\s+)?free\b/gi;

// Health or contaminant words. A WARN, not a FAIL: a claim with a cited source
// is allowed, so a person checks each hit.
const HEALTH_WORDS = [
  "arsenic", "chromium", "lead in", "lead levels", "lead pipes", "pfas", "pfoa", "nitrate", "uranium", "radon",
  "cancer", "carcinogen", "toxic", "toxin", "disease", "illness", "eczema",
  "cure", "cures", "healthier", "health risk", "health risks", "contaminant",
  "contaminants", "bacteria", "e. coli",
];
const HEALTH_RE = new RegExp(
  `\\b(${HEALTH_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`,
  "gi",
);

// US phone numbers in visible text and tel: links.
const PHONE_RE = /(?<!\d)(?:\+?1[\s.-]?)?\(?(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})(?!\d)/g;

async function findHtml(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "assets") continue;
      out.push(...(await findHtml(abs, base)));
    } else if (entry.name.endsWith(".html")) out.push(abs.slice(base.length + 1));
  }
  return out;
}

export function routeOf(file) {
  const p = file.split(sep).join("/");
  if (p === "index.html") return "/";
  if (p.endsWith("/index.html")) return "/" + p.slice(0, -"index.html".length);
  return "/" + p;
}

export function normalizeRoute(href) {
  if (!href) return null;
  let h = href.trim();
  if (/^(mailto:|tel:|sms:|javascript:|#)/i.test(h)) return null;
  h = h.replace(/^https?:\/\/(www\.)?selectsourcewater\.com/i, "");
  if (/^https?:\/\//i.test(h)) return null;
  h = h.split("#")[0].split("?")[0];
  if (!h.startsWith("/")) return null;
  if (!h.endsWith("/") && !/\.[a-z0-9]+$/i.test(h)) h += "/";
  return h;
}

function mainText(doc) {
  const main = doc.querySelector("main") || doc.body;
  if (!main) return "";
  const clone = main.cloneNode(true);
  clone.querySelectorAll("header, footer, nav, script, style, noscript, svg").forEach((n) => n.remove());
  // Join text nodes with a space. textContent glues neighbouring elements
  // together ("422-7765" + "790 Beaumont" -> "422-7765790"), which breaks
  // phone and word matching.
  const walker = doc.createTreeWalker(clone, doc.defaultView.NodeFilter.SHOW_TEXT);
  const parts = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.nodeValue);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function shingles(text, n = 5) {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const set = new Set();
  for (let i = 0; i + n <= words.length; i++) set.add(words.slice(i, i + n).join(" "));
  return set;
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const s of small) if (big.has(s)) inter++;
  return inter / (a.size + b.size - inter);
}

export function findFreeTest(text) {
  return [...text.matchAll(FREE_TEST)].map((m) => m[0]);
}

export function findPhones(text) {
  const bad = [];
  for (const m of text.matchAll(PHONE_RE)) {
    const digits = m[1] + m[2] + m[3];
    if (digits !== ALLOWED_PHONE_DIGITS) bad.push(m[0].trim());
  }
  return bad;
}

export function findHealthWords(text) {
  return [...new Set([...text.matchAll(HEALTH_RE)].map((m) => m[1].toLowerCase()))];
}

export function checkPage(html) {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const robots = doc.querySelector('meta[name="robots"]')?.getAttribute("content") || "";
  const refresh = doc.querySelector('meta[http-equiv="refresh" i]');
  const title = (doc.querySelector("title")?.textContent || "").trim();
  const desc = doc.querySelector('meta[name="description"]')?.getAttribute("content") || "";
  const h1s = doc.querySelectorAll("h1").length;
  const text = mainText(doc);
  const telLinks = [...doc.querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute("href").slice(4));
  const links = [...doc.querySelectorAll("a[href]")].map((a) => normalizeRoute(a.getAttribute("href"))).filter(Boolean);
  const issues = [];
  const fail = (rule, detail) => issues.push({ level: "FAIL", rule, detail });
  const warn = (rule, detail) => issues.push({ level: "WARN", rule, detail });

  const freeHits = [...findFreeTest(text), ...findFreeTest(title), ...findFreeTest(desc)];
  if (freeHits.length) fail("free-water-test", [...new Set(freeHits)].slice(0, 5).join(" | "));

  const phones = [...findPhones(text), ...telLinks.flatMap((t) => findPhones(t))];
  if (phones.length) fail("wrong-phone", [...new Set(phones)].join(", "));

  const health = findHealthWords(text);
  if (health.length) warn("health-or-contaminant-words", health.join(", "));

  if (!title) warn("title-missing", "");
  else if (title.length > TITLE_MAX) warn("title-too-long", `${title.length} chars: ${title}`);
  if (h1s !== 1) warn("h1-count", `${h1s} <h1> tags`);

  return {
    noindex: /noindex/i.test(robots),
    redirect: Boolean(refresh),
    title,
    text,
    links,
    issues,
  };
}

async function main() {
  const files = (await findHtml(DIST)).filter((f) => !f.startsWith("404"));
  const pages = [];
  for (const f of files) {
    const html = await readFile(join(DIST, f), "utf8");
    pages.push({ route: routeOf(f), ...checkPage(html) });
  }
  const indexable = pages.filter((p) => !p.noindex && !p.redirect && p.text.length > 0);

  // Orphans: indexable pages no other page links to.
  const linkedFrom = new Map(indexable.map((p) => [p.route, 0]));
  for (const p of pages) {
    for (const l of new Set(p.links)) {
      if (l !== p.route && linkedFrom.has(l)) linkedFrom.set(l, linkedFrom.get(l) + 1);
    }
  }
  for (const p of indexable) {
    if (p.route !== "/" && linkedFrom.get(p.route) === 0) {
      p.issues.push({ level: "WARN", rule: "orphan", detail: "no other page links here" });
    }
  }

  // Near copies.
  const sh = indexable.map((p) => ({ p, s: shingles(p.text) }));
  const dupPairs = [];
  for (let i = 0; i < sh.length; i++) {
    for (let j = i + 1; j < sh.length; j++) {
      const sim = jaccard(sh[i].s, sh[j].s);
      if (sim >= DUP_WARN) dupPairs.push({ a: sh[i].p.route, b: sh[j].p.route, sim });
    }
  }
  for (const d of dupPairs) {
    const level = d.sim >= DUP_FAIL ? "FAIL" : "WARN";
    const detail = `${Math.round(d.sim * 100)}% same as `;
    indexable.find((p) => p.route === d.a).issues.push({ level, rule: "near-copy", detail: detail + d.b });
    indexable.find((p) => p.route === d.b).issues.push({ level, rule: "near-copy", detail: detail + d.a });
  }

  // Report.
  const all = indexable.flatMap((p) => p.issues.map((i) => ({ route: p.route, ...i })));
  const count = (lvl, rule) => all.filter((i) => i.level === lvl && (!rule || i.rule === rule)).length;
  const rules = [...new Set(all.map((i) => `${i.level}|${i.rule}`))].sort();
  const lines = [];
  lines.push(`# Page check report`, "");
  lines.push(`Built pages read: ${pages.length}. Indexable pages checked: ${indexable.length}. Skipped (noindex or redirect): ${pages.length - indexable.length}.`, "");
  lines.push(`FAIL: ${count("FAIL")}. WARN: ${count("WARN")}. Near-copy pairs at ${Math.round(DUP_WARN * 100)}% or more: ${dupPairs.length}.`, "");
  lines.push("| Level | Rule | Pages |", "| --- | --- | --- |");
  for (const r of rules) {
    const [lvl, rule] = r.split("|");
    lines.push(`| ${lvl} | ${rule} | ${new Set(all.filter((i) => i.level === lvl && i.rule === rule).map((i) => i.route)).size} |`);
  }
  lines.push("", "## Every finding", "", "| Level | Page | Rule | Detail |", "| --- | --- | --- | --- |");
  for (const i of all.sort((a, b) => (a.level === b.level ? a.route.localeCompare(b.route) : a.level === "FAIL" ? -1 : 1))) {
    lines.push(`| ${i.level} | ${i.route} | ${i.rule} | ${String(i.detail).replace(/\|/g, "/").slice(0, 160)} |`);
  }
  const report = lines.join("\n") + "\n";
  if (OUT) await writeFile(OUT, report);
  else process.stdout.write(report);
  if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, report, { flag: "a" });
  console.error(`page-check: ${count("FAIL")} FAIL, ${count("WARN")} WARN across ${indexable.length} pages`);
  if (STRICT && count("FAIL") > 0) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(2);
  });
}
