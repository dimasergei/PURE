'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const media=require('../lib/studio-media'),tools=require('../lib/studio-tools');
const OWNER='a'.repeat(64),actor={owner_hash:OWNER,role:'ADMIN',actor_role:'ADMIN',method:'session'},id='11111111-1111-4111-a111-111111111111';
const response=data=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
test('image pricing rejects unbounded units and includes all supported billables',()=>{
  assert.equal(media.quoteEndpoint({provider_tag:'fixture',pricing:[{billable:'output_image',unit:'image',cost_usd:0.02},{billable:'input_image',unit:'image',cost_usd:0.01},{billable:'input_text',unit:'token',cost_usd:0.001}]},'test',2),0.044);
  assert.equal(media.quoteEndpoint({provider_tag:'fixture',pricing:[{billable:'output_image',unit:'token',cost_usd:0.001}]},'test',0),null);
  assert.equal(media.quoteEndpoint({provider_tag:'fixture',pricing:[{billable:'output_image',unit:'megapixel',cost_usd:0.01}]},'test',0),null);
  assert.equal(media.quoteEndpoint({provider_tag:'fixture',pricing:[{billable:'output_image',unit:'image',cost_usd:0}]},'test',0),0);
});
test('free-only image discovery never sends a generation when only paid models exist',async()=>{
  const calls=[],ctx={actor,env:{OPENROUTER_API_KEY:'test-only'},run:{routing:{mode:'auto_free'}},fetchImpl:async(url,options)=>{calls.push([url,options.method]);return response({data:[{id:'fixture/paid'}]});}};
  const result=await tools.execute({...ctx,tool_id:'generate_image',args:{prompt:'A test image'}});
  assert.equal(result.content.request_sent,false);assert.equal(result.content.error.code,'FREE_IMAGE_UNAVAILABLE');assert.equal(result.cost_usd,0);assert.equal(calls.length,1);assert.equal(calls[0][1],'GET');
});
test('verified free image generation pins the provider and persists a real private artifact',async()=>{
  const calls=[],stored=[];const ctx={actor,env:{OPENROUTER_API_KEY:'test-only'},idempotency_key:'same-step',run_id:id,run:{id,thread_id:id,routing:{mode:'auto_free'}},files:{createArtifact:async value=>{stored.push(value);return{file:{id,name:value.name,mime:value.mime,size:value.content.length}};}},fetchImpl:async(url,options)=>{
    calls.push({url,options});if(url.endsWith('/images/models'))return response({data:[{id:'fixture/picture:free'}]});
    if(url.endsWith('/endpoints'))return response({endpoints:[{provider_tag:'fixture',pricing:[{billable:'output_image',unit:'image',cost_usd:0}],supported_parameters:{aspect_ratio:{values:['1:1']},output_format:{values:['png']}}}]});
    return response({data:[{b64_json:Buffer.from('fixture-binary').toString('base64'),media_type:'image/png'}],usage:{cost:0}});
  }};
  const result=await media.generate({prompt:'test'},ctx);assert.equal(result.cost_usd,0);assert.deepEqual(result.artifact_ids,[id]);
  const request=JSON.parse(calls.at(-1).options.body);assert.deepEqual(request.provider,{only:['fixture'],allow_fallbacks:false});assert.equal(request.n,1);assert.equal(request.model,'fixture/picture:free');assert.equal(stored[0].content.toString(),'fixture-binary');assert.equal(stored[0].requestId,tools.stableUuid('image:same-step'));
});
test('paid media requires explicit permission and rejects an endpoint exceeding the reserved amount',async()=>{
  await assert.rejects(media.generate({prompt:'test',allow_paid:true},{run:{routing:{mode:'auto_free'}}}),error=>error.code==='PAID_IMAGE_BLOCKED');
  const calls=[];const ctx={actor,env:{OPENROUTER_API_KEY:'test-only'},run:{routing:{allow_paid:true}},fetchImpl:async(url)=>{calls.push(url);return response(url.endsWith('/images/models')?{data:[{id:'fixture/paid'}]}:{endpoints:[{provider_tag:'fixture',pricing:[{billable:'output_image',unit:'image',cost_usd:0.51}]}]});}};
  await assert.rejects(media.generate({prompt:'test',allow_paid:true},ctx),error=>error.code==='IMAGE_BUDGET_UNAVAILABLE');assert.equal(calls.length,2);
});
test('tools use actual arithmetic and protect external connections from undeclared use',async()=>{
  assert.deepEqual(tools.calculate({operation:'median',values:[9,1,2,5]}),{operation:'median',result:3.5,count:4});assert.throws(()=>tools.calculate({operation:'divide',values:[1,0]}),/undefined/);
  await assert.rejects(tools.execute({actor,tool_id:'call_connection_tool',args:{connection_id:id,tool_name:'write',arguments:{}},enabled_connection_ids:[]}),error=>error.code==='CONNECTION_NOT_ENABLED');
  await assert.rejects(tools.list({actor:{...actor,role:'TEAM'}}),error=>error.code==='ACCESS_DENIED');
});
test('public web reads preserve source URLs and revalidate every redirect',async()=>{
  const visited=[],ctx={request:async url=>{visited.push(url);return visited.length===1?{status:302,headers:{location:'https://docs.example.org/page'}}:{status:200,headers:{'content-type':'text/html'},text:'<title>Reference</title><script>hidden secret</script><p>Useful text</p><a href="/more">More</a>'};}};
  const result=await tools.webFetch('https://example.com/start',ctx);assert.equal(result.url,'https://docs.example.org/page');assert.equal(result.title,'Reference');assert.doesNotMatch(result.text,/hidden secret/);assert.equal(result.links[0].url,'https://docs.example.org/more');
  await assert.rejects(tools.webFetch('https://example.com/',{request:async()=>({status:302,headers:{location:'http://127.0.0.1/private'}})}),/HTTPS|public/);
});
