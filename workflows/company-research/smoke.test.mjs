import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Run the JavaScript embedded in this local template, not a separate copy.
// This small harness emulates the n8n item API and the full HTTP response.
// It makes no requests and does not read a token or load n8n.
const source = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const read = name => JSON.parse(source(name));
const workflow = read('company-research.n8n.json');
const samples = read('sample-profiles.json');
const node = name => workflow.nodes.find(n => n.name === name);
const http = node('Research companies').parameters;
const input = JSON.parse(node('Company input').parameters.jsonOutput);
const batch = {domains:samples.map(r => r.domain),companyResearch:true};
const evaluate = (program, context) => structuredClone(runInNewContext(program, context, {
  timeout: 800, contextCodeGeneration: { strings: false, wasm: false },
}));

function code(name, rows, plan) {
  const source = node(name).parameters.jsCode;
  return evaluate('(function(){\n' + source + '\n})()', {
    $input: { all: () => rows.map(json => ({ json })) },
    $: label => {
      assert.equal(label, 'Preview cost');
      return { first: () => ({ json: plan }) };
    },
  });
}

function prepare(data) {
  const items = code('Preview cost', [data]);
  assert.equal(items.length, 1);
  const plan = items[0].json;
  const expression = value => {
    const match = /^=\{\{(.*)\}\}$/.exec(value);
    return match ? evaluate(match[1], { $json: plan }) : value;
  };
  const query = Object.fromEntries(http.queryParameters.parameters.map(p => [p.name, expression(p.value)]));
  return { plan, query, body: JSON.parse(expression(http.jsonBody)) };
}

function report(data, body, statusCode = 201) {
  const { plan } = prepare(data);
  const results = code('Review company evidence', [{ body, statusCode, headers: { 'test-header': 'excluded' } }], plan);
  assert.equal(results.length, plan.uniqueCompanies);
  for (const item of results) {
    assert.deepEqual(item.pairedItem, { item: 0 });
    assert.equal(typeof item.json.nextStep, 'string');
    assert.ok(Object.values(item.json).every(v => v === null || ['string', 'number'].includes(typeof v)));
  }
  return results.map(item => item.json);
}

test('manual, inactive, one fixed paid endpoint, Header Auth only, no credential data or message nodes', () => {
  assert.equal(workflow.active, false);
  assert.deepEqual(workflow.pinData, {});
  assert.equal(workflow.settings.saveManualExecutions, false);
  const nodes = workflow.nodes.filter(n => n.type !== 'n8n-nodes-base.stickyNote');
  assert.deepEqual(nodes.map(n => n.type), ['manualTrigger', 'set', 'code', 'httpRequest', 'code']
    .map(type => 'n8n-nodes-base.' + type));
  assert.equal(new Set(workflow.nodes.map(n => n.id)).size, workflow.nodes.length);
  const expected = Object.fromEntries(nodes.slice(1).map((next, i) => [
    nodes[i].name, { main: [[{ node: next.name, type: 'main', index: 0 }]] },
  ]));
  assert.deepEqual(workflow.connections, expected);
  assert.equal(node('Company input').parameters.mode, 'raw');
  for (const n of nodes.filter(n => n.type.endsWith('.code'))) {
    assert.equal(n.parameters.mode, 'runOnceForAllItems');
  }
  assert.ok(workflow.nodes.every(n => !n.credentials && !n.webhookId));
  assert.doesNotMatch(JSON.stringify(workflow), /apify_api_|[?&]token=|\$env\b|process\.env|http:\/\/localhost/i);
  assert.doesNotMatch(JSON.stringify(samples), /@|mailto:|tel:|\/in\//i);
  assert.equal(http.method, 'POST');
  assert.equal(http.url, 'https://api.apify.com/v2/actors/danhper~domain-lead-intelligence/run-sync-get-dataset-items');
  assert.equal(http.authentication, 'genericCredentialType');
  assert.equal(http.genericAuthType, 'httpHeaderAuth');
  assert.ok(!http.sendHeaders && !http.headerParameters);
  assert.ok(http.sendQuery && http.sendBody && http.specifyBody === 'json');
  assert.equal(node('Research companies').retryOnFail, false);
  assert.equal(http.options.redirect.redirect.followRedirects, false);
  assert.deepEqual(http.options.response.response, { fullResponse: true, neverError: true, responseFormat: 'json' });
  assert.ok(http.options.timeout > 180000);
});


test('manual preview uses website profiles only with bounded spend and no index flags',()=>{
  const {plan,query,body}=prepare(input);
  assert.deepEqual(body,{domains:['signalbeam.dev'],companyResearch:true,requireHiringEvidence:false});
  assert.equal(plan.estimatedMaxUsd,'0.003');
  assert.equal(query.maxTotalChargeUsd,'0.01');
  assert.equal(query.view,'companyResearch');
  assert.equal(query.format,'json');
  assert.equal(query.timeout,'180');
  assert.deepEqual(prepare({companyUrl:'https://www.SignalBeam.Dev/somepage',companyResearch:true}).body,body);
  for(let n=1;n<=10;n++) {
    const domains=Array.from({length:n},(_,i)=>'sample'+i+'.com');
    const p=prepare({domains,companyResearch:true});
    assert.equal(p.plan.estimatedMaxUsd,(n*0.003).toFixed(3));
    assert.equal(p.query.maxTotalChargeUsd,(Math.ceil(n*3/10)/100).toFixed(2));
    assert.equal(p.body.domains.length,n);
  }
  const dedup=prepare({...input,domains:['stripe.com','https://www.Stripe.com/a','apify.com']});
  assert.deepEqual(dedup.body.domains,['stripe.com','apify.com']);
  assert.equal(dedup.plan.estimatedMaxUsd,'0.006');
});

test('stale hiring requests, ambiguous and private inputs cannot enter the paid step',()=>{
  for (const bad of [
    {...input,hiringOnly:true},{...input,hiringIndexOnly:true},{...input,hiringTitleKeywords:['sales']},
    {...input,companyResearch:false},{domains:['example.com']},{...input,companyUrl:'https://example.com'},
    {...input,domains:[]},{...input,domains:Array(11).fill('example.com')},{...input,token:'NO'},
    ...['127.0.0.1','x.test','localhost','https://a.com?secret=1','u@domain.com','https://foo.com#x','file:///tmp/a','demo.org:8000'].map(x=>({...input,domains:[x]}))
  ]) assert.throws(()=>prepare(bad));
});

test('profile order, website facts and manual review do not expose jobs or private errors',()=>{
  const rows=samples.map(x=>({...x,jobUrl1:'https://invalid.example',openJobs:42,error:'hidden-value'})).reverse();
  const data=report(batch,rows);
  assert.deepEqual(data.map(d=>d.domain),batch.domains);
  assert.ok(data.every(d=>d.outcome==='website_profile'&&d.sourceUrl&&d.checkedAt&&d.companyName));
  assert.doesNotMatch(JSON.stringify(data),/openJobs|jobUrl|hidden-value/);
  assert.doesNotMatch(JSON.stringify(samples),/openJobs|jobUrl|hiringStatus|matchingJobs/);
  assert.equal(report(batch,[rows[0]])[0].outcome,'missing_result');
  assert.equal(report(batch,[samples[0],samples[0]])[0].outcome,'ambiguous_result');
  for (const bad of [{mode:'wrong'},{sourceUrl:'file:///tmp/unsafe'},{checkedAt:'yesterday'},{profileMode:false}]) {
    const row=report(batch,[{...samples[0],...bad}])[0];
    assert.equal(row.outcome,'invalid_result');
    assert.equal(row.companyName,null);
  }
  const e=report(batch,[{...samples[0],status:'error',error:'internal reason'}])[0];
  assert.equal(e.outcome,'profile_error');
  assert.equal(e.sourceUrl,null);
  for (const code of [400,401,403,429,503]) {
    const output=report(batch,rows,code);
    assert.ok(output.every(d=>d.outcome===([401,403].includes(code)?'auth':'request_error') && d.companyName===null));
    assert.doesNotMatch(JSON.stringify(output),/hidden-value/);
  }
});
