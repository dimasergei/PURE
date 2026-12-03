'use strict';
// Production account transformations run against an in-memory filesystem. These
// fixtures never rebuild the shared output, authenticate a real user, or send mail.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const {createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
function generatedAccount(){
 const files=new Map(),key=file=>String(file).replaceAll('\\','/');
 const fakeFs={
  readFileSync(file){const name=key(file);if(files.has(name))return files.get(name);const source=path.join(root,name.replace(/^public-build\//,''));return fs.existsSync(source)?fs.readFileSync(source,'utf8'):'';},
  writeFileSync(file,value){files.set(key(file),String(value));},
  copyFileSync(from,to){files.set(key(to),fakeFs.readFileSync(from));},
  readdirSync(){return [];}
 };
 const run=file=>vm.runInNewContext(read(file),{require:name=>name==='node:fs'?fakeFs:require(name),console:{log(){}}},{filename:file,timeout:1000});
 run('site-build.cjs');run('manual-commerce-build.cjs');
 fakeFs.copyFileSync('account.js','public-build/account.js');fakeFs.copyFileSync('account.html','public-build/account.html');
 run('direct-checkout-build.cjs');run('account-experience-build.cjs');
 const source=files.get('public-build/account.js');new vm.Script(source);return source;
}
const source=generatedAccount(),user={id:'fixture-member',email:'researcher@example.test',user_metadata:{full_name:'Fixture Researcher'}};
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
async function page(route,{signedIn=false,storedReturn=null,origin='https://pure.example',google='',rejectGoogleToken=false,oauthRedirect=null,legacyYear=true}={}){
 const dom=new JSDOM('<body class="ap-site ap-account-site"><main class="account-page"><div class="account-shell"><section id="account-root" class="account-card"><h1 data-account-loading>Loading your account…</h1></section></div></main>'+(legacyYear?'<span id="year"></span>':'')+'</body>',{url:origin+route});
 const w=dom.window,assigned=[],replaced=[],panels=[],signins=[],signups=[],oauth=[],resets=[],requests=[],idTokens=[],googleInitializations=[],googleButtons=[];
 const externalNavigation=[];
 if(oauthRedirect)dom.reconfigure({windowTop:{location:{assign:href=>externalNavigation.push(href)}}});
 if(google){
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async(algorithm,bytes)=>{
   assert.equal(algorithm,'SHA-256');return createHash('sha256').update(bytes).digest();
  }}});
  w.TextEncoder=TextEncoder;
  if(google==='ready')w.google={accounts:{id:{
   initialize(config){googleInitializations.push(config);},
   renderButton(host,options){googleButtons.push(options);host.append(w.document.createElement('iframe'));}
  }}};
 }
 if(storedReturn)w.sessionStorage.setItem('ap-account-return',storedReturn);
 let onState;
 const auth={auth:{
  onAuthStateChange(callback){onState=callback;},
  getSession:async()=>({data:{session:signedIn?{user,access_token:'fixture-token'}:null}}),
  signInWithPassword:async value=>{signins.push(value);return {error:null};},
  signUp:async value=>{signups.push(value);return {data:{session:null},error:null};},
  signInWithOAuth:async value=>{oauth.push(value);return {data:{url:oauthRedirect},error:null};},
  ...(google?{signInWithIdToken:async value=>{
   idTokens.push(value);return rejectGoogleToken?{data:null,error:new Error('Fixture refusal')}:{data:{session:{user}},error:null};
  }}:{}),
  resetPasswordForEmail:async(email,options)=>{resets.push({email,options});return {};},
  updateUser:async()=>({error:null}),signOut:async()=>({})
 }};
 w.supabase={createClient:()=>auth};
 w.AltaWorkspace={renderAccountPanel:(route,element)=>{panels.push(route);element.textContent='Authenticated '+route;}};
 w.AccountExperience={profile:()=>panels.push('/account/profile')};
 w.DirectCheckout={overview:()=>panels.push('/account'),checkout:()=>panels.push('/checkout')};
 const {origin:currentOrigin,pathname,search}=new URL(w.location.href);
 const location={origin:currentOrigin,pathname,search,assign:next=>assigned.push(next),replace:next=>replaced.push(next)};
 const context={window:w,document:w.document,location,sessionStorage:w.sessionStorage,FormData:w.FormData,URL,URLSearchParams,Intl,Date,
  fetch:async endpoint=>{requests.push(endpoint);assert.equal(endpoint,'/api/customer-config');return {ok:true,json:async()=>({supabaseUrl:'https://fixture.invalid',anonKey:'fixture-public-key'})};}};
 vm.runInNewContext(read('account-navigation.js'),context,{timeout:1000});
 vm.runInNewContext(source,context,{timeout:1000});await tick();
 const restore=async()=>{w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));await tick();};
 return {dom,w,assigned,replaced,panels,signins,signups,oauth,externalNavigation,resets,requests,idTokens,googleInitializations,googleButtons,restore,
  signOut:()=>{signedIn=false;},recovery:()=>onState('PASSWORD_RECOVERY',{user})};
}
function authLink(env,route){
 const link=[...env.w.document.querySelectorAll('a[href]')].find(a=>new URL(a.href).pathname===route);
 assert.ok(link,'expected an auth link to '+route);return link.getAttribute('href');
}
function assertDestination(href,route,destination){
 const url=new URL(href,'https://pure.example');
 assert.equal(url.origin,'https://pure.example');assert.equal(url.pathname,route);
 assert.equal(url.searchParams.get('returnTo'),destination);
}
async function submit(env,id,values){
 const form=env.w.document.getElementById(id);assert.ok(form,'expected '+id+' form');
 for(const [name,value] of Object.entries(values)){
  const input=form.elements.namedItem(name);assert.ok(input,'expected '+name+' field');
  if(input.type==='checkbox')input.checked=Boolean(value);else input.value=value;
 }
 await form.onsubmit({preventDefault(){},currentTarget:form});
}

test('generated account client renders login without the retired footer year element',async()=>{
 const destination='/account/purchases?view=tracking';
 const env=await page('/account/login?returnTo='+encodeURIComponent(destination),{legacyYear:false});
 try{
  const document=env.w.document,form=document.getElementById('login');
  assert.equal(document.getElementById('year'),null);
  assert.equal(document.querySelector('[data-account-loading]'),null);
  assert.equal(document.querySelector('h1').textContent,'Sign in');
  assert.ok(document.body.classList.contains('ap-auth-page'));
  assert.ok(form);
  assert.equal(form.elements.email.type,'email');
  assert.equal(form.elements.password.type,'password');
  assert.equal(typeof form.onsubmit,'function');
  assert.ok(document.getElementById('google-signin'));
  assert.deepEqual(env.requests,['/api/customer-config']);
  assert.equal(env.w.sessionStorage.getItem('ap-account-return'),destination);
  assert.deepEqual(env.assigned,[]);
  assert.deepEqual(env.replaced,[]);
  assert.deepEqual(env.panels,[]);
  assert.deepEqual(env.signins,[]);
  await env.restore();
  assert.equal(document.getElementById('login'),form,'restoring the page preserves the initialized login form');
  assert.deepEqual(env.requests,['/api/customer-config'],'the missing footer element cannot trigger another initialization');
 }finally{env.dom.window.close();}
});

for(const route of ['/account/membership','/account/partner'])test(route+' keeps its destination through password login and the stored sign-in callback',async()=>{
 const destination=route+'?view=details';
 const guest=await page(destination);
 let login,signed,callback;
 try{
  assert.deepEqual(guest.assigned,[],'the protected loading page is excluded from browser history');
  assert.equal(guest.replaced.length,1);
  const loginUrl=new URL(guest.replaced[0],'https://pure.example');
  assert.equal(loginUrl.pathname,'/account/login');
  assert.equal(loginUrl.searchParams.get('returnTo'),destination);
  assert.deepEqual(guest.panels,[],'unauthenticated visitors never mount private program panels');
  login=await page(loginUrl.pathname+loginUrl.search);
  assert.ok(login.w.document.body.classList.contains('ap-auth-page'));
  assert.equal(login.w.document.querySelector('h1').textContent,'Sign in');
  const stored=login.w.sessionStorage.getItem('ap-account-return');assert.equal(stored,destination);
  const form=login.w.document.getElementById('login');
  form.elements.email.value='researcher@example.test';form.elements.password.value='Fixture-only-password1!';
  await form.onsubmit({preventDefault(){},currentTarget:form});
  assert.equal(login.signins.length,1);assert.equal(login.assigned.at(-1),destination);
  assert.equal(login.w.sessionStorage.getItem('ap-account-return'),null,'successful login consumes the saved destination');
  callback=await page('/account',{signedIn:true,storedReturn:stored});
  assert.deepEqual(callback.assigned,[destination],'OAuth or confirmation callback resumes the saved account page');
  assert.equal(callback.w.sessionStorage.getItem('ap-account-return'),null);
  signed=await page(destination,{signedIn:true});
  assert.deepEqual(signed.panels,[route]);assert.deepEqual(signed.assigned,[]);
  assert.equal(signed.w.document.body.classList.contains('ap-auth-page'),false,'signed-in program layouts remain separate from auth forms');
 }finally{guest.dom.window.close();login?.dom.window.close();callback?.dom.window.close();signed?.dom.window.close();}
});

test('account aliases preserve a safe canonical program destination',async()=>{
 const env=await page('/my-account/membership/?view=benefits');
 try{assertDestination(env.replaced[0],'/account/login','/account/membership?view=benefits');}
 finally{env.dom.window.close();}
});

test('the legacy subscriptions link reaches the canonical membership sign-in',async()=>{
 const alias=await page('/account/subscriptions');
 let canonical;
 try{
  assert.deepEqual(alias.replaced,['/account/membership']);
  canonical=await page(alias.replaced[0]);
  assertDestination(canonical.replaced[0],'/account/login','/account/membership');
 }finally{alias.dom.window.close();canonical?.dom.window.close();}
});

test('browser Back restores the account landing page and reflects a changed session',async()=>{
 const guest=await page('/my-account'),member=await page('/my-account',{signedIn:true});
 try{
  const root=guest.w.document.getElementById('account-root');
  root.innerHTML='<h1 data-account-loading>Loading your account…</h1>';
  await guest.restore();
  assert.equal(root.querySelector('h1').textContent,'Your account');
  assert.equal(authLink(guest,'/account/login'),'/account/login');
  assert.deepEqual(guest.requests,['/api/customer-config'],'restore reuses the original auth client');
  assert.deepEqual(guest.assigned,[]);
  assert.deepEqual(guest.replaced,[]);
  assert.deepEqual(member.panels,['/account']);
  await member.restore();
  assert.deepEqual(member.panels,['/account'],'returning to the active account preserves rendered state');
  member.signOut();
  await member.restore();
  assert.equal(member.w.document.querySelector('h1').textContent,'Your account');
  assert.ok(authLink(member,'/account/login'));
 }finally{guest.dom.window.close();member.dom.window.close();}
});

test('browser Back re-enables sign-in after cancelling Google and preserves checkout form state',async()=>{
 const login=await page('/account/login'),checkout=await page('/checkout',{signedIn:true});
 try{
  const button=login.w.document.getElementById('google-signin');
  await button.onclick();
  assert.equal(button.disabled,true);
  await login.restore();
  assert.equal(login.w.document.getElementById('google-signin').disabled,false);
  assert.ok(login.w.document.getElementById('login'));
  await checkout.restore();
  assert.deepEqual(checkout.panels,['/checkout']);
 }finally{login.dom.window.close();checkout.dom.window.close();}
});

test('embedded Google fallback opens the configured auth service at top level and retains checkout',async()=>{
 const destination='/checkout?member_stack=1&source=storefront',url='https://fixture.invalid/auth/v1/authorize?provider=google';
 const embedded=await page('/account/login?returnTo='+encodeURIComponent(destination),{oauthRedirect:url});
 try{
  await embedded.w.document.querySelector('#google-signin').onclick();
  assert.deepEqual(embedded.externalNavigation,[url]);
  assert.equal(embedded.oauth[0].options.skipBrowserRedirect,true);
  assert.equal(embedded.w.sessionStorage.getItem('ap-account-return'),destination);
 }finally{embedded.dom.window.close();}
});

test('Member Stack sign-in resumes the exact checkout and keeps regular guest orders open',async()=>{
 const destination='/checkout?member_stack=1&source=storefront',guest=await page(destination),regular=await page('/checkout');
 try{
  assertDestination(guest.replaced[0],'/account/login',destination);
  assert.deepEqual(guest.panels,[]);
  assert.deepEqual(regular.panels,['/checkout']);
 }finally{guest.dom.window.close();regular.dom.window.close();}
});

test('auth cross-links retain partner enrollment and membership checkout in fresh page contexts and through password reset feedback',async()=>{
 for(const destination of ['/account/partner','/checkout?plan=vip&period=monthly','/checkout?plan=elite&period=annual','/checkout?member_stack=1&source=storefront']){
  const pages=[];
  try{
   const login=await page('/account/login?returnTo='+encodeURIComponent(destination));pages.push(login);
   const signupHref=authLink(login,'/account/signup'),resetHref=authLink(login,'/account/reset-password');
   assertDestination(signupHref,'/account/signup',destination);
   assertDestination(resetHref,'/account/reset-password',destination);
   // No session storage is copied: these links work in independently opened tabs.
   const signup=await page(signupHref);pages.push(signup);
   assert.equal(signup.w.sessionStorage.getItem('ap-account-return'),destination);
   const loginHref=authLink(signup,'/account/login');assertDestination(loginHref,'/account/login',destination);
   const returned=await page(loginHref);pages.push(returned);
   await submit(returned,'login',{email:user.email,password:'Fixture-only-password1!'});
   assert.deepEqual(returned.assigned,[destination]);
   const reset=await page(resetHref);pages.push(reset);
   assert.equal(reset.w.sessionStorage.getItem('ap-account-return'),destination);
   assertDestination(authLink(reset,'/account/login'),'/account/login',destination);
   await submit(reset,'forgot',{email:user.email});
   assert.equal(reset.w.document.querySelector('h1').textContent,'Check your email');
   assertDestination(authLink(reset,'/account/login'),'/account/login',destination);
   assert.equal(reset.resets[0].options.redirectTo,'https://pure.example/account/reset-password','provider callback stays on its existing query-free URL');
  }finally{for(const env of pages)env.dom.window.close();}
 }
});

test('signup and password-update confirmation links carry the saved destination without changing email callback URLs',async()=>{
 const destination='/checkout?plan=vip&period=annual',signup=await page('/account/signup?returnTo='+encodeURIComponent(destination));
 let reset;
 try{
  await submit(signup,'signup',{name:'Fixture Researcher',email:user.email,password:'Fixture-only-password1!',confirm:'Fixture-only-password1!',research:true});
  assert.equal(signup.signups.length,1);assert.equal(signup.w.document.querySelector('h1').textContent,'Check your email');
  assertDestination(authLink(signup,'/account/login'),'/account/login',destination);
  assert.equal(signup.signups[0].options.emailRedirectTo,'https://pure.example/account','confirmation callback stays on its existing URL');
  reset=await page('/account/reset-password?type=recovery',{storedReturn:destination});
  await submit(reset,'newpw',{password:'Fixture-only-new-password2!',confirm:'Fixture-only-new-password2!'});
  assert.equal(reset.w.document.querySelector('h1').textContent,'Password updated');
  assertDestination(authLink(reset,'/account/login'),'/account/login',destination);
 }finally{signup.dom.window.close();reset?.dom.window.close();}
});

test('auth cross-links reuse only allowed saved destinations and never propagate external or private admin targets',async()=>{
 const destination='/account/membership?view=benefits';
 const saved=await page('/account/login',{storedReturn:destination});
 try{
  assertDestination(authLink(saved,'/account/signup'),'/account/signup',destination);
  assertDestination(authLink(saved,'/account/reset-password'),'/account/reset-password',destination);
 }finally{saved.dom.window.close();}
 for(const value of ['https://outside.example/checkout','//outside.example/checkout','/admin','/checkout\\outside','/checkout\r\nX-Test: yes']){
  const env=await page('/account/login?returnTo='+encodeURIComponent(value),{storedReturn:value});
  try{
   assert.equal(authLink(env,'/account/signup'),'/account/signup');
   assert.equal(authLink(env,'/account/reset-password'),'/account/reset-password');
  }finally{env.dom.window.close();}
 }
});

test('Google sign-in precedes the alternative divider and email form on both auth pages',async()=>{
 for(const route of ['/account/login','/account/signup']){
  const env=await page(route+'?returnTo='+encodeURIComponent('/checkout?plan=vip&period=monthly'));
  try{
   const google=env.w.document.getElementById('google-signin'),divider=env.w.document.querySelector('.account-divider'),form=env.w.document.querySelector('.account-form');
   assert.ok(google&&divider&&form);
   const follows=env.w.Node.DOCUMENT_POSITION_FOLLOWING;
   assert.ok(google.compareDocumentPosition(divider)&follows,'Google comes before the divider');
   assert.ok(divider.compareDocumentPosition(form)&follows,'the divider separates Google from email');
   assert.equal(env.w.document.querySelectorAll('.account-divider').length,1);
   await google.onclick();assert.equal(env.oauth.length,1);assert.equal(env.oauth[0].provider,'google');
   const callback=new URL(env.oauth[0].options.redirectTo);
   assert.equal(callback.pathname,'/account');assert.equal(callback.search,'','OAuth callback URL remains query-free');
  }finally{env.dom.window.close();}
 }
});

test('branded Google popup exchanges a single nonce-bound token and resumes the original checkout',async()=>{
 const destination='/checkout?plan=vip&period=monthly',origin='https://getpurelabs.com';
 const loginPage=await page('/account/login?returnTo='+encodeURIComponent(destination),{origin,google:'ready'});
 try{
  const host=loginPage.w.document.getElementById('google-identity');
  assert.equal(host.hidden,false);
  assert.equal(loginPage.w.document.getElementById('google-signin').hidden,true);
  assert.ok(host.querySelector('iframe'));
  const [init]=loginPage.googleInitializations;
  assert.match(init.client_id,/\.apps\.googleusercontent\.com$/);
  assert.equal(init.ux_mode,'popup');
  assert.equal(init.use_fedcm_for_button,true);
  await init.callback({credential:'fixture-id-token'});
  await init.callback({credential:'fixture-replayed-token'});
  assert.equal(loginPage.idTokens.length,1);
  const [exchange]=loginPage.idTokens;
  assert.equal(exchange.provider,'google');
  assert.equal(exchange.token,'fixture-id-token');
  assert.match(exchange.nonce,/^[a-f0-9]{64}$/);
  assert.equal(createHash('sha256').update(exchange.nonce).digest('hex'),init.nonce);
  assert.deepEqual(loginPage.oauth,[]);
  assert.deepEqual(loginPage.assigned,['/account']);
  const resumed=await page('/account',{origin,signedIn:true,storedReturn:loginPage.w.sessionStorage.getItem('ap-account-return')});
  try{assert.deepEqual(resumed.assigned,[destination]);}finally{resumed.w.close();}
 }finally{loginPage.w.close();}
});

test('failed Google token exchange rotates the nonce and a blocked script restores the redirect fallback',async()=>{
 const origin='https://getpurelabs.com';
 const refused=await page('/account/signup',{origin,google:'ready',rejectGoogleToken:true});
 const blocked=await page('/account/login?returnTo=%2Faccount%2Fpartner',{origin,google:'blocked'});
 try{
  const [initial]=refused.googleInitializations;
  await initial.callback({credential:'fixture-refused-token'});
  assert.equal(refused.googleInitializations.length,2);
  assert.notEqual(initial.nonce,refused.googleInitializations[1].nonce);
  assert.match(refused.w.document.getElementById('google-error').textContent,/couldn’t be completed/);
  assert.deepEqual(refused.assigned,[]);
  const script=blocked.w.document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
  assert.ok(script);
  script.onerror();
  await tick();
  const fallback=blocked.w.document.getElementById('google-signin');
  assert.equal(fallback.hidden,false);
  assert.equal(blocked.w.document.getElementById('google-identity').hidden,true);
  await fallback.onclick();
  assert.equal(blocked.oauth[0].options.redirectTo,origin+'/account/partner');
 }finally{refused.w.close();blocked.w.close();}
});

test('partner Google and signup callbacks use one exact route and retain enrollment across tabs',async()=>{
 const destination='/account/partner';
 const signup=await page('/account/signup?returnTo='+encodeURIComponent(destination+'?source=publisher'));
 const pages=[signup];
 try{
  await signup.w.document.getElementById('google-signin').onclick();
  await submit(signup,'signup',{name:'Fixture Researcher',email:user.email,password:'Fixture-only-password1!',confirm:'Fixture-only-password1!',research:true});
  const callback=new URL(signup.oauth[0].options.redirectTo);
  assertDestination(callback.href,destination,null);
  assert.equal(signup.signups[0].options.emailRedirectTo,callback.href);
  assert.equal(callback.search,'','only the fixed partner route travels to the provider');
  const address=callback.pathname+'?code=fixture-code';
  const arrived=await page(address,{signedIn:true,storedReturn:destination+'?source=publisher'});pages.push(arrived);
  assert.deepEqual(arrived.assigned,[]);
  assert.deepEqual(arrived.panels,[destination]);
  assert.equal(arrived.w.sessionStorage.getItem('ap-account-return'),null);
  const unsigned=await page(address);pages.push(unsigned);
  assertDestination(unsigned.replaced[0],'/account/login',destination);
  assert.deepEqual(unsigned.panels,[]);
  const priorCallback=await page('/account?returnTo=%2Faccount%2Fpartner&code=fixture-code',{signedIn:true,storedReturn:'/account/membership'});pages.push(priorCallback);
  assert.deepEqual(priorCallback.assigned,[destination]);
  assert.equal(priorCallback.w.sessionStorage.getItem('ap-account-return'),null);
 }finally{for(const env of pages)env.dom.window.close();}
});

test('production aliases reach the canonical browser origin before creating an auth session',async()=>{
 const route='/account/login?returnTo=%2Faccount%2Fpartner';
 for(const origin of ['https://altapurelabs.com','https://www.altapurelabs.com','https://www.getpurelabs.com','http://getpurelabs.com']){
  const alias=await page(route,{origin});
  try{
   assert.deepEqual(alias.replaced,['https://getpurelabs.com'+route]);
   assert.deepEqual(alias.requests,[]);
  }finally{alias.dom.window.close();}
 }
 const canonical=await page(route,{origin:'https://getpurelabs.com'});
 const reset=await page('/account/reset-password?returnTo=%2Faccount%2Fpartner',{origin:'https://getpurelabs.com'});
 try{
  await canonical.w.document.getElementById('google-signin').onclick();
  assert.equal(canonical.oauth[0].options.redirectTo,'https://getpurelabs.com/account/partner');
  await submit(reset,'forgot',{email:user.email});
  assert.equal(reset.resets[0].options.redirectTo,'https://getpurelabs.com/account/reset-password');
  reset.recovery();
  await submit(reset,'newpw',{password:'Fixture-only-new-password2!',confirm:'Fixture-only-new-password2!'});
  assert.equal(authLink(reset,'/account/login'),'/account/login?returnTo=%2Faccount%2Fpartner');
 }finally{canonical.dom.window.close();reset.dom.window.close();}
});

test('OAuth and email callbacks ignore untrusted partner-like destinations',async()=>{
 for(const destination of ['//outside.example/account/partner','/account/partner/../profile','/admin','/account/partner%3Fbad']){
  const signup=await page('/account/signup?returnTo='+encodeURIComponent(destination));
  try{
   await signup.w.document.getElementById('google-signin').onclick();
   await submit(signup,'signup',{name:'Fixture Researcher',email:user.email,password:'Fixture-only-password1!',confirm:'Fixture-only-password1!',research:true});
   assert.equal(signup.oauth[0].options.redirectTo,'https://pure.example/account');
   assert.equal(signup.signups[0].options.emailRedirectTo,'https://pure.example/account');
  }finally{signup.dom.window.close();}
 }
});

test('the compact auth presentation is applied only by auth renderers, including recovery and success screens',async()=>{
 for(const [route,id,title] of [['/account/login','login','Sign in'],['/account/signup','signup','Create your account'],['/account/reset-password','forgot','Reset your password'],['/account/reset-password?type=recovery','newpw','Choose a new password']]){
  const env=await page(route);
  try{
   assert.ok(env.w.document.body.classList.contains('ap-auth-page'),route);
   assert.ok(env.w.document.getElementById(id),route);assert.equal(env.w.document.querySelector('h1').textContent,title);
   if(id==='forgot'){
    const form=env.w.document.getElementById(id);form.elements.email.value=user.email;
    await form.onsubmit({preventDefault(){},currentTarget:form});
    assert.equal(env.w.document.querySelector('h1').textContent,'Check your email');
    assert.ok(env.w.document.body.classList.contains('ap-auth-page'),'success message retains the compact auth presentation');
   }
  }finally{env.dom.window.close();}
 }
 const account=await page('/account',{signedIn:true}),checkout=await page('/checkout',{signedIn:true});
 try{
  assert.equal(account.w.document.body.classList.contains('ap-auth-page'),false);
  assert.equal(checkout.w.document.body.classList.contains('ap-auth-page'),false);
  assert.ok(checkout.w.document.body.classList.contains('ap-checkout-page'));
  account.recovery();assert.ok(account.w.document.body.classList.contains('ap-auth-page'),'recovery event gets the auth layout');
  assert.ok(account.w.document.getElementById('newpw'));
  checkout.recovery();assert.ok(checkout.w.document.body.classList.contains('ap-auth-page'));
  assert.equal(checkout.w.document.body.classList.contains('ap-checkout-page'),false,'a recovery form replaces checkout rather than inheriting its wide layout');
 }finally{account.dom.window.close();checkout.dom.window.close();}
});
