'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'admin-marketing.html'),'utf8');
const source=fs.readFileSync(path.join(root,'admin-marketing.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const settle=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const prospect={name:'Evidence Skin Studio',email:'partnerships@example.test',url:'https://example.test/contact',source_url:'https://example.test/contact',source_title:'Business contact',source_excerpt:'Skin studio in Waterloo. Business enquiries: partnerships@example.test.',contact_verified:true,discovered_at:'2026-12-08T06:00:00Z',platform:'Other'};
function fixture(){
  return {
    calls:[],revision:0,workspace:{leads:[],messages:[],style:'Direct and professional.'},
    engine:{available:true,routing:'automatic',providers:[{id:'venice',name:'Venice',configured:true}],search_available:true,search_name:'Web search'},
    email:{connected:true,account:'support@getpurelabs.com',sending_enabled:true},
    async handle(body){
      if(!body)return {authenticated:true,ai_enabled:this.engine.available,engine:this.engine,email:this.email,workspace:this.workspace,revision:this.revision,instagram:{connected:false},instagram_messages:[]};
      if(body.action==='save_workspace'){this.workspace=clone(body.payload);return {revision:++this.revision};}
      if(body.action==='discover')return {leads:[prospect],provider:'venice',model:'configured-model',notes:[]};
      if(body.action==='draft')return {draft:'Hello, would you be open to discussing a skincare retail partnership with PURE?',subject:'Skincare retail partnership',provider:'venice',model:'configured-model',sent:false};
      if(body.action==='email_inbox')return {threads:[{id:'thread-1',subject:'Re: PURE retail partnership',from:'Evidence Skin Studio <partnerships@example.test>',snippet:'Please send your catalogue.',date:'2026-12-08T06:00:00Z',unread:true}]};
      if(body.action==='email_thread')return {thread:{id:body.thread_id,subject:'Re: PURE retail partnership',messages:[{id:'message-1',from:'Evidence Skin Studio <partnerships@example.test>',to:'support@getpurelabs.com',date:'2026-12-08T06:00:00Z',body:'Please send your catalogue.',outgoing:false}]}};
      if(body.action==='email_send')return {sent:true,receipt:{id:'receipt-1'}};
      throw Error('Unexpected action '+body.action);
    }
  };
}
async function harness(t,api=fixture()){
  const errors=[],virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM(html,{url:'https://getpurelabs.com/admin-marketing.html',runScripts:'outside-only',virtualConsole}),{window}=dom;
  window.structuredClone=clone;
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.confirm=()=>true;
  window.PureAdminAuth={authenticated:true,bindForm(options){Promise.resolve().then(()=>options.onAuthenticated());},async logout(){this.authenticated=false;},async fetch(url,options={}){
    const body=options.body?JSON.parse(options.body):null;api.calls.push({url,body});
    try{return new Response(JSON.stringify(await api.handle(body)),{status:200,headers:{'Content-Type':'application/json'}});}
    catch(error){return new Response(JSON.stringify({error:error.message}),{status:502,headers:{'Content-Type':'application/json'}});}
  }};
  window.eval(source);await settle();
  t.after(()=>{window.close();assert.deepEqual(errors,[]);});
  const $=id=>window.document.getElementById('mk-'+id);
  const submit=id=>$(id).dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  const input=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new window.Event('input',{bubbles:true}));};
  const cache=()=>JSON.parse(window.localStorage.getItem('altapure_marketing_workspace_v1'));
  return {window,$,api,submit,input,cache,async discover(){input('discovery-business','Skincare retailers');submit('discovery-form');await settle();},async saveAndDraft(){await this.discover();$('discovery-results').querySelector('.mk-button:not(.mk-outline)').click();submit('draft-form');await settle();}};
}
const calls=(api,action)=>api.calls.filter(call=>call.body?.action===action);

test('discovery retains public sources, saves chosen leads, and drafts without sending',async t=>{
  const h=await harness(t);assert.equal(h.$('app').hidden,false);assert.equal(h.$('find-leads').disabled,false);
  await h.saveAndDraft();
  assert.equal(calls(h.api,'discover').length,1);
  assert.equal(calls(h.api,'discover')[0].body.location,'Waterloo, Ontario');
  assert.equal(calls(h.api,'discover')[0].body.business_type,'Skincare retailers');
  assert.equal(h.$('draft-dialog').open,true);assert.equal(h.$('draft-recipient').value,prospect.email);
  assert.equal(h.$('draft-subject').value,'Skincare retail partnership');
  assert.equal(calls(h.api,'draft')[0].body.source_url,prospect.source_url);
  assert.equal(calls(h.api,'email_send').length,0);
  h.$('mark-drafted').click();
  const saved=h.cache().leads[0];assert.equal(saved.source_url,prospect.source_url);assert.equal(saved.contact_verified,true);assert.equal(saved.draft_subject,'Skincare retail partnership');assert.equal(saved.stage,'Drafted');
  await h.discover();assert.equal(h.$('discovery-results').querySelector('.mk-outline').textContent,'Saved');assert.equal(h.cache().leads.length,1);
});

test('missing integrations show their real state and do not offer unusable sending',async t=>{
  const api=fixture();api.engine={available:false,search_available:false,reason:'No provider configured.'};api.email={connected:false,sending_enabled:false,reason:'No mailbox connected.'};
  const h=await harness(t,api);assert.equal(h.$('find-leads').disabled,true);assert.equal(h.$('email-refresh').disabled,true);assert.equal(h.$('send-email').disabled,true);assert.match(h.$('discovery-help').textContent,/No provider configured/);
  h.$('add-button').click();h.input('name','Manual prospect');h.submit('lead-form');assert.equal(h.cache().leads[0].name,'Manual prospect');
  assert.equal(calls(api,'discover').length,0);assert.equal(calls(api,'email_send').length,0);
});

test('untrusted search content is text-only and results without safe sources are excluded',async t=>{
  const api=fixture(),normal=api.handle;api.handle=async function(body){if(body?.action==='discover')return {leads:[{...prospect,name:'<img src=x onerror=alert(1)>',source_excerpt:'<script>bad()</script>'},{name:'Unsafe',source_url:'javascript:alert(1)'}]};return normal.call(this,body);};
  const h=await harness(t,api);await h.discover();
  assert.equal(h.$('discovery-results').querySelectorAll('article').length,1);assert.equal(h.$('discovery-results').querySelector('img,script'),null);assert.match(h.$('discovery-results').textContent,/<img src=x/);assert.match(h.$('discovery-status').textContent,/1 sourced result/);
});

test('email retries keep their request ID and provider confirmation requires an explicit supplied choice',async t=>{
  const api=fixture(),normal=api.handle;let attempts=0;
  api.handle=async function(body){
    if(body?.action==='email_send'){
      if(++attempts===1)throw Error('Delivery state is temporarily unavailable.');
      return {pending:true,request_id:body.request_id,provider_confirmation:{provider:'Gmail',tool_name:'send_email',forms:[{id:'approval-1',message:'Send the displayed message?',schema:{properties:{decision:{title:'Decision',enum:['allow','deny'],enumNames:['Send this email','Do not send']}},required:['decision']}}]}};
    }
    if(body?.action==='email_confirm')return {sent:true,receipt:{id:'confirmed-send'}};
    return normal.call(this,body);
  };
  const h=await harness(t,api);await h.saveAndDraft();h.$('send-email').click();await settle();h.$('send-email').click();await settle();
  const sends=calls(api,'email_send');assert.equal(sends.length,2);assert.equal(sends[0].body.request_id,sends[1].body.request_id);assert.equal(sends[0].body.reviewed,true);
  const dialog=h.$('mail-confirmation'),select=dialog.querySelector('select');assert.equal(dialog.open,true);assert.equal(select.value,'');
  dialog.querySelector('form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));await settle();assert.equal(calls(api,'email_confirm').length,0);
  select.value='0';dialog.querySelector('form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.deepEqual(calls(api,'email_confirm')[0].body.responses,{'approval-1':{action:'accept',content:{decision:'allow'}}});
  assert.equal(calls(api,'email_send').length,2);assert.equal(h.cache().leads[0].stage,'Contacted');assert.equal(h.cache().messages[0].confirmed,true);assert.match(h.$('alert').textContent,/confirmed email sent/);
});

test('provider cancellation uses the supplied form IDs and does not mark a prospect contacted',async t=>{
  const api=fixture(),normal=api.handle;
  api.handle=async function(body){
    if(body?.action==='email_send')return {pending:true,request_id:body.request_id,provider_confirmation:{provider:'Gmail',forms:[{id:'cancel-me',message:'Approve email?',schema:{properties:{answer:{enum:[true,false]}},required:['answer']}}]}};
    if(body?.action==='email_confirm')return {cancelled:true};return normal.call(this,body);
  };
  const h=await harness(t,api);await h.saveAndDraft();h.$('send-email').click();await settle();h.$('mail-confirmation').querySelector('button[type=button]').click();await settle();
  assert.deepEqual(calls(api,'email_confirm')[0].body.responses,{'cancel-me':{action:'cancel'}});assert.equal(h.cache().leads[0].stage,'New');assert.equal(h.cache().messages.length,0);assert.match(h.$('draft-status').textContent,/cancelled/);
});

test('choosing the provider denial option reports cancellation without a send error',async t=>{
  const api=fixture(),normal=api.handle;
  api.handle=async function(body){
    if(body?.action==='email_send')return {pending:true,request_id:body.request_id,provider_confirmation:{provider:'Gmail',expires_at:'2026-12-08T07:00:00Z',forms:[{id:'decision',message:'Allow sending?',schema:{properties:{answer:{enum:['ALLOW_ONCE','DENY_ONCE'],enumNames:['Allow once','Deny once']}},required:['answer']}}]}};
    if(body?.action==='email_confirm')return {cancelled:true,sent:false};return normal.call(this,body);
  };
  const h=await harness(t,api);await h.saveAndDraft();h.$('send-email').click();await settle();const dialog=h.$('mail-confirmation');
  assert.match(dialog.textContent,/Request expires/);dialog.querySelector('select').value='1';dialog.querySelector('form').dispatchEvent(new h.window.Event('submit',{bubbles:true,cancelable:true}));await settle();
  assert.equal(calls(api,'email_confirm')[0].body.responses.decision.content.answer,'DENY_ONCE');assert.equal(dialog.open,false);assert.match(h.$('draft-status').textContent,/cancelled/);assert.equal(h.cache().messages.length,0);
});

test('connected inbox reads genuine messages and sends only an explicitly reviewed reply',async t=>{
  const h=await harness(t);h.$('section-select').value='email';h.$('section-select').dispatchEvent(new h.window.Event('change'));await settle();
  assert.equal(h.$('panel-email').hidden,false);h.$('email-threads').querySelector('button').click();await settle();
  assert.match(h.$('email-detail').textContent,/Please send your catalogue/);assert.equal(h.$('email-reply-to').value,prospect.email);
  h.$('email-draft').click();await settle();assert.equal(calls(h.api,'email_send').length,0);assert.ok(h.$('email-reply').value);
  h.input('email-reply','Thanks for your interest. Which skincare categories do you currently stock?');h.$('email-send').click();await settle();
  const sent=calls(h.api,'email_send')[0].body;assert.equal(sent.thread_id,'thread-1');assert.equal(sent.to,prospect.email);assert.equal(sent.reviewed,true);assert.match(h.$('email-reply-status').textContent,/confirmed your reply was sent/);
});

test('reply recipient comes from an incoming message even when the connection name is only a label',async t=>{
  const api=fixture(),normal=api.handle;api.email.account='Business Gmail';
  api.handle=async function(body){const result=await normal.call(this,body);if(body?.action==='email_thread')result.thread.messages.push({id:'sent-1',from:'PURE <support@getpurelabs.com>',to:prospect.email,body:'Thank you.',outgoing:true});return result;};
  const h=await harness(t,api);h.$('email-refresh').click();await settle();h.$('email-threads').querySelector('button').click();await settle();assert.equal(h.$('email-reply-to').value,prospect.email);
});

test('reviewed long email is sent in full while bounded history and the full draft both save',async t=>{
  const h=await harness(t);await h.saveAndDraft();const message='A'.repeat(5500);h.input('draft-output',message);h.$('send-email').click();await settle();
  assert.equal(calls(h.api,'email_send')[0].body.body.length,5500);assert.equal(h.cache().messages[0].text.length,4000);assert.equal(h.cache().leads[0].draft.length,5500);
});

test('late discovery results cannot repopulate a signed-out workspace',async t=>{
  const api=fixture(),normal=api.handle;let release;
  api.handle=async function(body){if(body?.action==='discover')return new Promise(resolve=>{release=()=>resolve({leads:[prospect]});});return normal.call(this,body);};
  const h=await harness(t,api);h.input('discovery-business','Skincare retailers');h.submit('discovery-form');await settle();assert.ok(release);
  h.window.PureAdminAuth.authenticated=false;h.window.dispatchEvent(new h.window.CustomEvent('pure-admin-auth-change',{detail:{authenticated:false}}));release();await settle();
  assert.equal(h.$('app').hidden,true);assert.equal(h.$('discovery-results').childElementCount,0);assert.equal(calls(api,'email_send').length,0);
});

test('editing a sourced prospect preserves provenance and invalidates a changed contact',async t=>{
  const h=await harness(t);await h.discover();h.$('discovery-results').querySelector('.mk-outline').click();h.$('leads').querySelector('button').click();h.input('email','different@example.test');h.submit('lead-form');
  const saved=h.cache().leads[0];assert.equal(saved.source_url,prospect.source_url);assert.equal(saved.source_excerpt,prospect.source_excerpt);assert.equal(saved.contact_verified,false);
});
