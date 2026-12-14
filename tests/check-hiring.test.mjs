import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {check, lookup, parse, report} from "../check-hiring.mjs";

const domain = "example.org";
const fixture = {
  domain, title:"C++", status:"matched", openJobs:205, matchingJobs:120, matchingAdded7d:1,
  observedSince:"2026-11-01T09:00:00.000Z", checkedAt:"2026-11-02T09:00:00.000Z",
  boardUrl:"https://jobs.example.org/",
  examples:[{title:"C++ Developer", location:"Remote", url:"https://jobs.example.org/123",
    firstSeenAt:"2026-11-02T09:00:00.000Z", publishedAt:null, baseline:false}],
};
const reply = change => async () => Response.json({...fixture, ...change});
test("public domains are normalized and deduplicated, parameters are encoded once",async()=>{
  const calls=[];
  const {output,failed} = await check(["WWW.EXAMPLE.org",domain,"--title","C++","--json"],async (url,options)=>{
    calls.push([url.href,options]);
    return Response.json(fixture);
  });
  assert.equal(failed,false);
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],"https://hiring.signalbeam.dev/api/company?domain=example.org&title=C%2B%2B&source=github");
  assert.equal(calls[0][1].redirect,"error");
  assert.deepEqual(JSON.parse(output),[fixture]);
});
test("invalid options are rejected before contacting the service",()=>{
  for (const args of [[],["http://example.org"],["a@example.org"],["127.0.0.1"],["a.local/path"],["x"],["--unsafe"],[domain,"--json","--csv"],[domain,"--title"],[domain,"--title","x\nz"],[domain,"--title","a@b.c"],[domain,"--title","C","--title","C++"],Array.from({length:11},(_,i)=>i+".org")]) {
    assert.throws(()=>parse(args));
  }
});
test("a full-board count and observation interval are independent of the example limit",async()=>{
  const {output} = await check([domain,"--title","C++"],reply());
  assert.match(output,/120 of 205/);
  assert.match(output,/1 newly observed/);
  assert.ok(output.includes(fixture.observedSince)&&output.includes(fixture.checkedAt));
  assert.ok(output.includes(fixture.examples[0].url));
  assert.equal((await lookup(domain,"C++",reply({matchingJobs:0,matchingAdded7d:0,examples:[]}))).matchingJobs,0);
});
test("unknown and unavailable coverage never return zero or examples",async()=>{
  for (const status of ["not_indexed","unavailable"]) {
    const row=await lookup(domain,"C++",reply({status}));
    assert.equal(row.status,status);
    assert.equal(row.matchingJobs,null);
    assert.equal(row.openJobs,null);
    assert.equal(row.examples.length,0);
    assert.match(report([row]),/unknown/);
    assert.doesNotMatch(report([row],"csv"),/"0"/);
  }
});
test("network errors and invalid source data leave usable results in input order",async()=>{
  for (const bad of [reply({domain:"wrong.org"}), reply({title:null}), reply({matchingJobs:900}),
    reply({matchingAdded7d:-1}),reply({observedSince:"2030-01-01"}),reply({checkedAt:null}),reply({status:"invalid"}),
    reply({boardUrl:"javascript:alert(1)"}),reply({examples:[{...fixture.examples[0],url:"https://me@example.org/"}]}),
    async()=>new Response("",{status:429}), async()=>{throw Error("timeout")},async()=>new Response("bad")]) {
    const {output,failed}=await check(["other.org",domain,"--title","C++","--json"],async(url)=>{
      if(url.searchParams.get("domain")===domain) return bad();
      return Response.json({...fixture,domain:"other.org"});
    });
    assert.ok(failed);
    const rows=JSON.parse(output);
    assert.equal(rows[0].status,"matched");
    assert.equal(rows[1].status,"error");
    assert.equal(rows[1].matchingJobs,null);
  }
});
test("CSV preserves punctuation and neutralizes formulas, and labels cannot write terminal controls",async()=>{
  const csv=report([{...fixture,title:'=SUM("a,b")'}],"csv");
  assert.ok(csv.includes('"\'=SUM(""a,b"")"'));
  assert.equal(csv.split("\r\n").length,2);
  assert.ok(csv.endsWith('"https://jobs.example.org/123",,'));
  const result=await check([domain,"--title","C++"],reply({examples:[{...fixture.examples[0],title:"\x1b[33m\nrole"}]}));
  assert.doesNotMatch(result.output,/\x1b/);
});
test("CLI --help usage and README SHA-256 match check-hiring.mjs",()=>{
  const root=new URL("../",import.meta.url);
  const cliPath=new URL("check-hiring.mjs",root);
  const help=execFileSync(process.execPath,[cliPath.pathname,"--help"],{encoding:"utf8"});
  assert.match(help,/^Usage: node check-hiring\.mjs /);
  const sha256=createHash("sha256").update(readFileSync(cliPath)).digest("hex");
  const readme=readFileSync(new URL("README.md",root),"utf8");
  const section=readme.split("## Compare up to ten companies")[1]?.split("\n## ")[0]??"";
  assert.ok(section,"README.md must include the Compare up to ten companies section");
  const digests=section.match(/\b[0-9a-f]{64}\b/g)??[];
  assert.ok(digests.length>=3,"README.md install instructions must document the SHA-256 literal");
  for (const digest of digests) assert.equal(digest,sha256,"README.md documented digest must match check-hiring.mjs");
  assert.ok(section.includes("shasum -a 256 -c -"),"README.md must use fail-closed shasum -a 256 -c -");
  assert.ok(section.includes("test ! -e check-hiring.mjs"),"README.md must avoid overwriting existing check-hiring.mjs");
});
