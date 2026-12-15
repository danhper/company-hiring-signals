#!/usr/bin/env node
// Match employer domains locally against SignalBeam's static public careers directory.
// Downloads https://hiring.signalbeam.dev/links.json once and never transmits input domains.
import {realpathSync} from "node:fs";
import {pathToFileURL} from "node:url";

export const DIRECTORY_URL = "https://hiring.signalbeam.dev/links.json";
export const MAX_DOMAINS = 500;
const MAX_STDIN_BYTES = 262_144;
const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PROVIDER_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

export const USAGE = `Usage: node check-hiring.mjs --links [DOMAIN ...] [--stdin | -] [--json | --csv]
Example: node check-hiring.mjs --links stripe.com linear.app example.org
Example: node check-hiring.mjs --links --csv < domains.txt > careers-links.csv
Downloads ${DIRECTORY_URL} once and matches up to ${MAX_DOMAINS} bare domains locally.
Input domains are never transmitted. Shared job counts and --title searches are paused.`;

function inputError(message) {
  const err = new Error(message);
  err.exitCode = 2;
  return err;
}

function directoryError(message) {
  const err = new Error(message);
  err.exitCode = 1;
  return err;
}

const stripControls = value =>
  String(value ?? "")
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");

const cleanText = value => stripControls(value).replace(/\s+/g, " ").trim().slice(0, 300);

function httpsLink(raw) {
  if (typeof raw !== "string" || raw.length > 2048 || /[\p{Cc}\p{Cf}\s]/u.test(raw)) {
    throw directoryError("Directory contained an invalid careers URL.");
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw directoryError("Directory contained an invalid careers URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw directoryError("Directory contained a non-HTTPS or credentialed careers URL.");
  }
  return url.href;
}

function normalizeInputDomain(raw) {
  if (typeof raw !== "string") {
    throw inputError("Use bare employer domains such as stripe.com without schemes, paths, query strings, or email addresses.");
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 253) {
    throw inputError("Use bare employer domains such as stripe.com without schemes, paths, query strings, or email addresses.");
  }
  const domain = trimmed.toLowerCase().replace(/^www\./, "");
  if (!DOMAIN_PATTERN.test(domain)) {
    throw inputError("Use bare employer domains such as stripe.com without schemes, paths, query strings, or email addresses.");
  }
  return domain;
}

export function parse(args, stdinText = "") {
  if (!Array.isArray(args)) throw inputError("Expected an array of command arguments.");
  let linksMode = false;
  let useStdin = false;
  let format = "text";
  const rawTokens = [];

  for (let i = 0; i < args.length; i++) {
    const value = args[i];
    if (typeof value !== "string") throw inputError("Command arguments must be strings.");
    if (value === "--links") {
      linksMode = true;
    } else if (value === "--stdin" || value === "-") {
      useStdin = true;
    } else if (value === "--json" || value === "--csv") {
      if (format !== "text") throw inputError("Choose a single output format (--json or --csv).");
      format = value.slice(2);
    } else if (value === "--title" || value.startsWith("--title=")) {
      throw inputError(
        "Shared job counts and --title searches are paused for source permissions review. Pass --links without --title to match domains locally to employer careers pages.",
      );
    } else if (value.startsWith("-")) {
      throw inputError(`Unknown option: ${cleanText(value)}. Pass --links to match domains locally.`);
    } else {
      rawTokens.push(value);
    }
  }

  if (!linksMode) {
    throw inputError(
      "Shared job counts and listings are paused for source permissions review. Pass --links to match up to 500 domains locally against /links.json without sending your list.",
    );
  }

  if (stdinText !== undefined && stdinText !== null && stdinText !== "") {
    if (typeof stdinText !== "string") throw inputError("Standard input must be text.");
    if (Buffer.byteLength(stdinText, "utf8") > MAX_STDIN_BYTES) {
      throw inputError("Standard input exceeds 256 KiB limit. Supply at most 500 bare domains.");
    }
    for (const line of stdinText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      for (const token of trimmed.split(/[\s,;]+/)) {
        if (token) rawTokens.push(token);
      }
    }
  }

  if (rawTokens.length < 1 || rawTokens.length > MAX_DOMAINS) {
    throw inputError(`Supply 1 to ${MAX_DOMAINS} bare employer domains as arguments or via standard input.`);
  }

  const domains = new Set();
  for (const token of rawTokens) {
    domains.add(normalizeInputDomain(token));
  }
  return {domains: [...domains], format, useStdin};
}

export async function readStdin(stream = process.stdin) {
  const chunks = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    total += buf.length;
    if (total > MAX_STDIN_BYTES) {
      throw inputError("Standard input exceeds 256 KiB limit. Supply at most 500 bare domains.");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function parseDirectory(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw directoryError("Directory payload was not a JSON object.");
  }
  if (
    data.directory !== "available" ||
    data.hiringCountsAvailable !== false ||
    typeof data.reviewDate !== "string" ||
    !DATE_PATTERN.test(data.reviewDate) ||
    !Array.isArray(data.employers)
  ) {
    throw directoryError("Directory payload failed status or schema verification.");
  }
  const byDomain = new Map();
  for (const item of data.employers) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw directoryError("Directory contained an invalid employer entry.");
    }
    const domain = typeof item.domain === "string" ? item.domain.trim().toLowerCase() : "";
    if (!domain || domain.length > 253 || domain.startsWith("www.") || !DOMAIN_PATTERN.test(domain) || byDomain.has(domain)) {
      throw directoryError("Directory contained an invalid or duplicate employer domain.");
    }
    const name = cleanText(item.name);
    const provider = cleanText(item.provider).toLowerCase();
    if (!name || !PROVIDER_PATTERN.test(provider)) {
      throw directoryError("Directory contained incomplete employer metadata.");
    }
    const boardUrl = httpsLink(item.boardUrl);
    byDomain.set(domain, {domain, name, provider, boardUrl});
  }
  return {reviewDate: data.reviewDate, byDomain};
}

export function csvCell(value) {
  if (value == null || value === "") return "";
  const raw = String(value);
  const needsPrefix = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u.test(raw);
  const sanitized = stripControls(raw).slice(0, 2048);
  const safe = needsPrefix ? "'" + sanitized : sanitized;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function report(payload, format = "text") {
  const results = Array.isArray(payload) ? payload : payload?.results;
  const reviewDate = Array.isArray(payload) ? "" : cleanText(payload?.reviewDate ?? "");
  if (!Array.isArray(results)) throw directoryError("Expected an array of matched results.");

  const cleanRows = results.map(row => {
    const domain = normalizeInputDomain(row.domain);
    if (row.status === "matched") {
      const name = cleanText(row.name);
      const provider = cleanText(row.provider).toLowerCase();
      if (!name || !PROVIDER_PATTERN.test(provider)) {
        throw directoryError("Matched row is missing required employer metadata.");
      }
      return {domain, status: "matched", name, provider, boardUrl: httpsLink(row.boardUrl)};
    }
    if (row.status === "unknown") {
      return {domain, status: "unknown", name: null, provider: null, boardUrl: null};
    }
    throw directoryError("Unexpected directory match status.");
  });

  if (format === "json") {
    return JSON.stringify(
      {results: cleanRows, reviewDate: reviewDate || null, hiringCountsAvailable: false},
      null,
      2,
    );
  }
  if (format === "csv") {
    const header = "domain,status,name,provider,boardUrl,reviewDate";
    const lines = cleanRows.map(r =>
      [r.domain, r.status, r.name, r.provider, r.boardUrl, reviewDate || null].map(csvCell).join(","),
    );
    return [header, ...lines].join("\r\n");
  }
  const matched = cleanRows.filter(r => r.status === "matched").length;
  const lines = cleanRows.map(r =>
    r.status === "matched"
      ? `${r.domain} — matched · ${r.name} (${r.provider}) · ${r.boardUrl}`
      : `${r.domain} — unknown · Not in directory; check the employer website directly.`,
  );
  lines.push(
    `Summary: ${matched} matched, ${cleanRows.length - matched} unknown (${cleanRows.length} unique domains${reviewDate ? ", directory reviewed " + reviewDate : ""}).`,
    "Note: A careers link does not establish open roles. Shared job counts and listings are paused.",
  );
  return lines.join("\n");
}

export async function check(args, options = {}) {
  const opts = typeof options === "function" ? {fetchFn: options} : (options ?? {});
  const fetchFn = opts.fetchFn ?? fetch;
  const {domains, format} = parse(args, opts.stdin ?? "");

  let response;
  try {
    response = await fetchFn(DIRECTORY_URL, {
      method: "GET",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: {accept: "application/json"},
    });
  } catch {
    throw directoryError(`Failed to fetch ${DIRECTORY_URL}. Check your connection or https://hiring.signalbeam.dev/status.`);
  }
  if (!response || !response.ok) {
    const status = response?.status ? ` (HTTP ${response.status})` : "";
    throw directoryError(`Directory request to ${DIRECTORY_URL} failed${status}.`);
  }
  let rawJson;
  try {
    rawJson = await response.json();
  } catch {
    throw directoryError(`Directory response from ${DIRECTORY_URL} was not valid JSON.`);
  }
  const {reviewDate, byDomain} = parseDirectory(rawJson);
  const results = domains.map(domain => {
    const hit = byDomain.get(domain);
    return hit
      ? {domain, status: "matched", name: hit.name, provider: hit.provider, boardUrl: hit.boardUrl}
      : {domain, status: "unknown", name: null, provider: null, boardUrl: null};
  });
  const payload = {results, reviewDate, hiringCountsAvailable: false};
  return {...payload, output: report(payload, format)};
}

function shouldReadImplicitStdin(args, isTTY) {
  if (!args.includes("--links")) return false;
  if (args.includes("--stdin") || args.includes("-")) return true;
  if (isTTY) return false;
  const hasPositional = args.some(a => a !== "-" && !a.startsWith("-"));
  return !hasPositional;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    console.log(USAGE);
  } else {
    try {
      const stdin = shouldReadImplicitStdin(args, Boolean(process.stdin.isTTY)) ? await readStdin() : "";
      const {output} = await check(args, {stdin});
      console.log(output);
    } catch (err) {
      const code = err?.exitCode === 1 ? 1 : 2;
      const suffix = code === 2 ? "\n" + USAGE : "";
      console.error(cleanText(err?.message || "Lookup failed.") + suffix);
      process.exitCode = code;
    }
  }
}
