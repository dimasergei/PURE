'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const provider=require('../lib/studio-provider'), openai=require('../lib/studio-openai');
const env={VENICE_ADMIN_KEY:'fixture-venice-admin',VENICE_INFERENCE_KEY:'fixture-venice',OPENAI_API_KEY:'fixture-openai'};
const json=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
const route=(id='openai/gpt-6-luna')=>provider.selectRoute({models:[openai.modelRecord(id.slice(7))],routing:{mode:'fixed_paid',model_id:id,allow_paid:true,budget_usd:1}});
const sse=events=>new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
test('Venice denial does not block authenticated OpenAI model discovery',async()=>{
  const r=await provider.discoverProviders({env,fetchImpl:async(url,opts)=>{
    assert.equal(opts.redirect,'error');
    if(url==='https://api.venice.ai/api/v1/api_keys/rate_limits'){
      assert.equal(opts.headers.Authorization,'Bearer fixture-venice-admin');
      return json({data:{accessPermitted:false,balances:{USD:0,DIEM:0}}});
    }
    assert.equal(url,'https://api.openai.com/v1/models');assert.equal(opts.headers.Authorization,'Bearer fixture-openai');
    return json({data:[{id:'gpt-6-luna'},{id:'unpriced-model'}]});
  }});
  assert.equal(r.providers[0].connected,false);assert.equal(r.providers[0].error.code,'PROVIDER_ACCESS');
  assert.equal(r.providers[1].connected,true);assert.equal(r.models.length,1);assert.equal(r.models[0].id,'openai/gpt-6-luna');
  assert.ok(!JSON.stringify(r).includes('fixture-openai'));
});
test('fixed and provider-scoped routes fetch only their own catalogue',async()=>{
  const fetched=[];
  const fetchImpl=async(url,opts)=>{
    fetched.push(url);
    if(url==='https://api.openai.com/v1/models'){assert.equal(opts.headers.Authorization,'Bearer fixture-openai');return json({data:[{id:'gpt-6-luna'}]});}
    assert.equal(url,'https://api.venice.ai/api/v1/models?type=text');assert.equal(opts.headers.Authorization,'Bearer fixture-venice');return json({data:[]});
  };
  const models=await provider.catalog({env,fetchImpl,catalogProvider:'openai'});
  assert.equal(models[0].id,'openai/gpt-6-luna');
  assert.deepEqual(fetched,['https://api.openai.com/v1/models']);
  await provider.catalog({env,fetchImpl,catalogProvider:'venice'});
  assert.deepEqual(fetched,['https://api.openai.com/v1/models','https://api.venice.ai/api/v1/models?type=text']);
});
test('provider scope never spends OpenAI credits on an old Venice auto route',()=>{
  const models=[openai.modelRecord('gpt-6-luna')];
  assert.throws(()=>provider.selectRoute({models,routing:{mode:'auto_paid',allow_paid:true,budget_usd:1}}),{code:'BUDGET_EXCEEDED'});
  assert.throws(()=>provider.selectRoute({models,routing:{mode:'auto_free'}}),{code:'FREE_CAPACITY_UNAVAILABLE'});
  assert.equal(provider.selectRoute({models,routing:{mode:'auto_paid',allow_paid:true,budget_usd:1,provider_scope:'openai'}}).provider,'openai');
  const uncapped=provider.selectRoute({models,routing:{mode:'auto_paid',allow_paid:true,provider_scope:'openai'}});assert.equal(uncapped.provider,'openai');assert.equal(uncapped.policy.budget_usd,null);assert.equal(openai.requestBody({route:uncapped,messages:[{role:'user',content:'Hello'}]}).model,'gpt-6-luna');
});
test('direct OpenAI Responses requests stream replies and conservatively account for tokens',async()=>{
  const messages=[{role:'system',content:'Answer briefly.'},{role:'user',content:'Say hello.'}];
  let text='';
  const result=await provider.streamTurn({route:route(),messages,onEvent:e=>{text+=e.text;}},{env,fetchImpl:async(url,opts)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(opts.headers.Authorization,'Bearer fixture-openai');
    const body=JSON.parse(opts.body);assert.equal(body.model,'gpt-6-luna');assert.equal(body.store,false);assert.equal(body.service_tier,'default');assert.equal(body.input[0].role,'developer');assert.equal(body.venice_parameters,undefined);
    return sse([{type:'response.output_text.delta',delta:'Hello'},{type:'response.completed',response:{id:'resp_test',status:'completed',output:[{type:'message',role:'assistant',id:'msg_test',content:[{type:'output_text',text:'Hello!'}]}],usage:{input_tokens:100,output_tokens:10,total_tokens:110}}}]);
  }});
  assert.equal(text,'Hello!');assert.equal(result.assistant.provider,'openai');assert.equal(result.assistant.content,'Hello!');assert.ok(result.usage.cost>0);assert.ok(result.usage.cost<=provider.estimateCost(route(),messages));
});
test('completed OpenAI tool batch carries only native encrypted continuation; incomplete batches are pruned',()=>{
  const r=route(), output=openai.outputResult({id:'resp_tool',status:'completed',output:[{type:'reasoning',id:'rs_test',encrypted_content:'opaque',summary:[]},{type:'function_call',id:'fc_test',call_id:'call_test',name:'lookup',arguments:'{}'}],usage:{input_tokens:20,output_tokens:20}},r);
  const assistant=output.assistant;
  assert.equal(assistant.tool_calls[0].function.name,'lookup');
  const complete=openai.wireInput([{role:'user',content:'Look up the item'},assistant,{role:'tool',tool_call_id:'call_test',content:'Receipt'}],r.model_id);
  assert.equal(complete[1].encrypted_content,'opaque');assert.equal(complete[2].call_id,'call_test');assert.equal(complete[3].type,'function_call_output');
  const other=openai.wireInput([{role:'user',content:'Look up the item'},assistant,{role:'tool',tool_call_id:'call_test',content:'Receipt'}],'openai/gpt-6.2-sol');
  assert.ok(!JSON.stringify(other).includes('opaque'));
  assert.equal(openai.wireInput([{role:'user',content:'Look up the item'},assistant],r.model_id).length,1);
});
test('quota failures do not expose upstream credential or error body',async()=>{
  await assert.rejects(provider.streamTurn({route:route(),messages:[{role:'user',content:'hello'}]},{env,fetchImpl:async()=>new Response(JSON.stringify({error:{code:'insufficient_quota',message:'secret fixture-openai'}}),{status:429})}),e=>e.code==='PROVIDER_CREDITS'&&!e.message.includes('fixture-openai'));
});
