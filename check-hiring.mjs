#!/usr/bin/env node
// This client only reads SignalBeam's public hiring API. No API key or paid step.
import {realpathSync} from "node:fs";
import {pathToFileURL} from "node:url";

const USAGE = `Usage: node check-hiring.mjs DOMAIN [DOMAIN ...] [--title "phrase"] [--json | --csv]
Example: node check-hiring.mjs stripe.com linear.app --title engineer
Free read-only lookup for up to 10 public domains (up to 3 job links each) via hiring.signalbeam.dev.
Larger batches or optional paid careers-page search: https://github.com/danhper/company-hiring-signals#check-a-spreadsheet-of-company-domains`;

export function parse(args) {
  let title = "", format = "text";
  const domains = new Set();
  for (let i = 0; i < args.length; i++) {
    const value = args[i];
    if (value === "--title") {
      const phrase = args[++i]?.trim();
      if (title || !phrase || phrase.startsWith("--") || phrase.length > 100 || /[\p{Cc}\p{Cf}@]/u.test(phrase)) {
        throw new Error("Supply one short title phrase.");
      }
      title = phrase;
    } else if (value === "--json" || value === "--csv") {
      if (format !== "text") throw new Error("Choose a single output format.");
      format = value.slice(2);
    } else {
      const domain = value.toLowerCase().replace(/^www\./,"");
      if (domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
        throw new Error("Use bare domains such as linear.app. Check the command options.");
      }
      domains.add(domain);
    }
  }
  if (domains.size < 1 || domains.size > 10) throw new Error("Supply 1 to 10 public domains.");
  return {domains: [...domains], title, format};
}

const count = n => Number.isSafeInteger(n) && n >= 0;
const text = x => String(x ?? "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").trim().slice(0, 300);
function link(s) {
  const url = new URL(s);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid source");
  return url.href;
}
function timestamp(x) {
  if (typeof x !== "string") throw new Error("Invalid date");
  return new Date(x).toISOString();
}

export async function lookup(domain, title, fetchFn = fetch) {
  const url = new URL("https://hiring.signalbeam.dev/api/company");
  url.searchParams.set("domain", domain);
  if (title) url.searchParams.set("title", title);
  url.searchParams.set("source", "github");
  const key = {domain, title: title || null};
  const blank = {openJobs: null, matchingJobs: null, matchingAdded7d: null, checkedAt: null,
    observedSince: null, boardUrl: null, examples: []};
  try {
    const response = await fetchFn(url, {
      redirect: "error", signal: AbortSignal.timeout(15000), headers: {accept: "application/json"},
    });
    if (!response.ok) throw new Error("Request failed");
    const data = await response.json();
    if (data.domain !== domain || data.title !== key.title) throw new Error("Wrong response");
    if (data.status === "not_indexed" || data.status === "unavailable") {
      return {...key, status: data.status, ...blank};
    }
    const {openJobs, matchingJobs, matchingAdded7d} = data;
    const checkedAt = timestamp(data.checkedAt), observedSince = timestamp(data.observedSince);
    if (data.status !== "matched" || ![openJobs, matchingJobs, matchingAdded7d].every(count) ||
        matchingAdded7d > matchingJobs || matchingJobs > openJobs || observedSince > checkedAt ||
        !Array.isArray(data.examples) || data.examples.length > Math.min(3,matchingJobs)) {
      throw new Error("Incomplete evidence");
    }
    const examples = data.examples.map(job => ({
      title: text(job.title), location: text(job.location), url: link(job.url),
      firstSeenAt: timestamp(job.firstSeenAt), publishedAt: job.publishedAt ? timestamp(job.publishedAt) : null,
      baseline: job.baseline === true,
    }));
    return {...key, status: "matched", openJobs, matchingJobs, matchingAdded7d,
      observedSince, checkedAt, boardUrl: link(data.boardUrl), examples};
  } catch {
    return {...key, status: "error", ...blank};
  }
}

function csvCell(value) {
  if (value == null) return "";
  const raw = String(value);
  const safe = /^\s*[=+\-@＝＋－＠]/u.test(raw) ? "'"+raw : raw;
  return '"'+safe.replaceAll('"','""')+'"';
}

export function report(rows, format) {
  if (format === "json") return JSON.stringify(rows, null, 2);
  if (format === "csv") {
    const fields = ["domain", "title", "status", "matchingJobs", "openJobs", "matchingAdded7d",
      "observedSince", "checkedAt", "boardUrl"];
    const header = [...fields, "jobUrl1", "jobUrl2", "jobUrl3"].join(",");
    return [header, ...rows.map(r => [
      ...fields.map(k => r[k]), ...[0,1,2].map(i => r.examples[i]?.url)
    ].map(csvCell).join(","))].join("\r\n");
  }
  return rows.map(r => {
    if (r.status !== "matched") return `${r.domain} — ${r.status}. Hiring activity unknown.`;
    return [
      `${r.domain} — ${r.matchingJobs} of ${r.openJobs} open titles${r.title ? " containing "+JSON.stringify(r.title) : ""}`,
      `  ${r.matchingAdded7d} newly observed, still open from ${r.observedSince} through ${r.checkedAt}.`,
      "  "+r.boardUrl,
      ...r.examples.map(j => `  • ${j.title}${j.location ? " · "+j.location : ""}\n    ${j.url}`),
    ].join("\n");
  }).join("\n\n");
}

export async function check(args, fetchFn = fetch) {
  const {domains, title, format} = parse(args);
  const rows = [];
  for (const domain of domains) rows.push(await lookup(domain, title, fetchFn));
  return {output: report(rows, format), failed: rows.some(row => row.status === "error")};
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length === 1 && ["--help","-h"].includes(args[0])) console.log(USAGE);
  else try {
    const {output, failed} = await check(args);
    console.log(output);
    if (failed) process.exitCode = 1;
  } catch (e) {
    console.error(e.message + "\n" + USAGE);
    process.exitCode = 2;
  }
}
