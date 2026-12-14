import test from "node:test";
import assert from "node:assert/strict";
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
