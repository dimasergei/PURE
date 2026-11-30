(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const filterToggle = $('mk-filter-toggle');
  const prospectFilters = $('mk-prospect-filters');
  const key = 'altapure_marketing_workspace_v1';
  const stages = ['New','Qualified','Drafted','Contacted','Replied','Negotiating','Partner','Dormant'];
  const fields = ['name','handle','platform','followers','views','stage','email','followup','url','niche','notes'];
  const clean = (value,max=1000) => String(value ?? '').trim().slice(0,max);
  const today = () => new Date().toLocaleDateString('en-CA');
  const fmt = n => Number(n || 0).toLocaleString();
  const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'm-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  const safeURL = value => { try {const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';} };
  const original = {leads:[],messages:[],style:'Direct and professional. Ask whether the creator is open to a long-term collaboration; do not imply we reviewed content we have not seen. No unverified claims.'};
  let data = read(), selected='',draftId='', aiAvailable=false, loggedIn=false;
  let revision=0,remoteReady=false,syncTimer=null,syncRunning=false,syncQueued=false;
  let workspaceOpening=null,workspaceEpoch=0;
  let instagram={connected:false,credentials_configured:false},igMessages=[];
  let igMedia={};
  let igMediaStatus={};
  const igMediaChecked=new Set();
  let igMediaLoading=false;
  const igProfileKey='altapure_ig_participant_names_v1';
  let igProfiles={};
  try{const saved=JSON.parse(localStorage.getItem(igProfileKey)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))igProfiles=saved;}catch{}
  function rememberIgProfiles(items){
    if(!items||typeof items!=='object'||Array.isArray(items))return;
    for(const [id,profile] of Object.entries(items)){
      if(/^\d{5,30}$/.test(id)&&/^[a-zA-Z0-9._]{1,30}$/.test(profile?.username||''))igProfiles[id]={username:profile.username,name:clean(profile.name,120)};
    }
    try{localStorage.setItem(igProfileKey,JSON.stringify(igProfiles));}catch{}
  }
  function participantLabel(id){const profile=igProfiles[id];return profile?.username?'@'+profile.username:'Instagram user '+id;}

  function read(){
    try{
      const raw=JSON.parse(localStorage.getItem(key)||'null');
      if(!raw || typeof raw !== 'object')return structuredClone(original);
      return {
        leads:Array.isArray(raw.leads)?raw.leads.slice(0,5000).map(normalize):[],
        messages:Array.isArray(raw.messages)?raw.messages.slice(-10000).filter(m=>m && typeof m==='object'):[],
        style:clean(raw.style,2000)||original.style
      };
    }catch{return {leads:[],messages:[],style:original.style};}
  }
  function normalize(input){
    const v={id:clean(input.id||uid(),100),updated:clean(input.updated||new Date().toISOString(),40),created:clean(input.created||new Date().toISOString(),40)};
    for(const f of fields)v[f]=clean(input[f],f==='notes'?3000:f==='url'?1000:254);
    v.followers=Math.max(0,Math.min(1000000000,Number(v.followers)||0));
    v.views=Math.max(0,Math.min(1000000000,Number(v.views)||0));
    v.stage=stages.includes(v.stage)?v.stage:'New';
    v.platform=['Instagram','TikTok','YouTube','Other'].includes(v.platform)?v.platform:'Other';
    v.url=safeURL(v.url);
    v.draft=clean(input.draft,6000);
    return v;
  }
  function save(){
    try{
      localStorage.setItem(key,JSON.stringify(data));
      if(remoteReady)queueCloudSave();
      return true;
    }catch{notice('Could not save browser backup. Export JSON and check browser storage.',true);return false;}
  }
  function queueCloudSave(){
    syncQueued=true;
    $('mk-sync-status').textContent='Saving…';
    clearTimeout(syncTimer);
    syncTimer=setTimeout(persistCloud,350);
  }
  async function persistCloud(){
    if(!remoteReady||syncRunning)return;
    syncRunning=true;
    try{
      while(syncQueued){
        syncQueued=false;
        const snapshot=JSON.parse(JSON.stringify(data));
        const reply=await endpoint({action:'save_workspace',revision,payload:snapshot});
        revision=reply.revision;
        $('mk-sync-status').textContent='Cloud saved';
        $('mk-crm-state').textContent='Synced';
      }
    }catch(err){
      $('mk-sync-status').textContent='Cloud sync needs attention';
      $('mk-crm-state').textContent='Sync error';
      notice(err.message+' Local backup is preserved. Do not clear this browser until synced.',true);
    }finally{
      syncRunning=false;
    }
  }
  function notice(message,error=false){const el=$('mk-alert');el.textContent=message||'';el.style.color='#111111';el.style.fontWeight=error?'800':'600';}
  function elem(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;}
  async function endpoint(body,path='/api/customer-config?marketing=admin'){
    const opt={method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{}};
    if(body)opt.body=JSON.stringify(body);
    const r=await window.PureAdminAuth.fetch(path,opt);
    const payload=await r.json().catch(()=>({error:'Unable to read server response.'}));
    if(!window.PureAdminAuth.authenticated){showLogin('Sign in to continue.');throw Error('Sign in to continue.');}
    if(!r.ok)throw Error(payload.error||'Marketing endpoint unavailable.');
    return payload;
  }
  function showApp(){loggedIn=true;$('mk-login').hidden=true;$('mk-app').hidden=false;$('mk-style').value=data.style;render();notice('');}
  function showLogin(message){loggedIn=false;remoteReady=false;clearTimeout(syncTimer);workspaceEpoch++;workspaceOpening=null;$('mk-app').hidden=true;$('mk-login').hidden=false;if(message){$('mk-login-error').hidden=false;$('mk-login-error').textContent=message;}}
  async function loadWorkspace(){
    const ticket=workspaceEpoch;
    try{
      const status=await endpoint();
      if(ticket!==workspaceEpoch||!window.PureAdminAuth.authenticated)return;
      aiAvailable=status.ai_enabled===true;
      $('mk-ai-state').textContent=aiAvailable?'Available — draft review required':'Not configured — editable templates available';
      const cached=data;
      const remote=status.workspace;
      if(remote&&Array.isArray(remote.leads)&&Array.isArray(remote.messages)){
        data={leads:remote.leads.map(normalize),messages:remote.messages,style:remote.style||original.style};
      }
      revision=Number(status.revision)||0;
      instagram=status.instagram||{connected:false};
      igMessages=Array.isArray(status.instagram_messages)?status.instagram_messages:[];
      remoteReady=true;
      try{localStorage.setItem(key,JSON.stringify(data));}catch{}
      $('mk-login-error').hidden=true;showApp();
      $('mk-sync-status').textContent='Connected to Supabase';
      $('mk-crm-state').textContent='Synced';
      const existingIds=new Set(data.leads.map(x=>x.id));
      const existingHandles=new Set(data.leads.map(x=>String(x.handle||'').toLowerCase()).filter(Boolean));
      const localOnly=cached.leads.filter(x=>!existingIds.has(x.id)&&!(x.handle&&existingHandles.has(String(x.handle).toLowerCase())));
      const existingMessageIds=new Set(data.messages.map(x=>x.id));
      const localMessages=cached.messages.filter(x=>x.id&&!existingMessageIds.has(x.id));
      if(localOnly.length||localMessages.length){
        // Preserve previous browser-only CRM work even if the cloud has been seeded.
        data.leads.push(...localOnly);data.messages.push(...localMessages);
        save();render();notice('Recovered '+localOnly.length+' previous creator records and '+localMessages.length+' conversation notes into the shared CRM.');
      }
      const result=new URLSearchParams(location.search).get('instagram');
      if(result){switchPanel('instagram');notice(result==='connected'?'Instagram connected. Inbox synchronization is ready.':'Instagram connection status: '+result.replaceAll('_',' '));history.replaceState(null,'',location.pathname);}
    }catch(err){showLogin(err.message);}
  }

  function login(){
    if(workspaceOpening)return workspaceOpening;
    const task=loadWorkspace().finally(()=>{if(workspaceOpening===task)workspaceOpening=null;});
    workspaceOpening=task;return task;
  }

  function find(id){return data.leads.find(x=>x.id===id);}
  function render(){
    if(!loggedIn)return;
    const due=data.leads.filter(x=>x.followup && x.followup<=today() && x.stage!=='Dormant');
    $('mk-total').textContent=fmt(data.leads.length);
    $('mk-contacted').textContent=fmt(data.leads.filter(x=>['Contacted','Replied','Negotiating','Partner'].includes(x.stage)).length);
    $('mk-replied').textContent=fmt(data.leads.filter(x=>['Replied','Negotiating','Partner'].includes(x.stage)).length);
    $('mk-due').textContent=fmt(due.length);
    renderLeads();renderConversations();renderStages();renderInstagram();
  }
  function renderLeads(){
    const q=$('mk-search').value.trim().toLowerCase(),stage=$('mk-filter').value;
    const leads=data.leads.filter(p=>(!stage||p.stage===stage)&&(!q||[p.name,p.handle,p.niche,p.notes,p.email].some(v=>String(v||'').toLowerCase().includes(q))));
    const sort=$('mk-sort').value;
    const filterCount = Number(Boolean(stage)) + Number(sort !== 'followup');
    filterToggle.textContent = filterCount ? `Filters (${filterCount})` : 'Filters';
    filterToggle.classList.toggle('ap-filter-active', Boolean(filterCount));
    leads.sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):sort==='followers'?b.followers-a.followers:sort==='recent'?(b.updated||'').localeCompare(a.updated||''):((a.followup||'9999-12-31').localeCompare(b.followup||'9999-12-31')));
    const tbody=$('mk-leads');
    tbody.replaceChildren();
    if(!leads.length){
      const row=elem('tr');
      const message=elem('td',data.leads.length?'No matching prospects.':'Add your first prospect or import a CSV.','mk-prospect-empty');
      message.colSpan=6;
      row.append(message);
      tbody.append(row);
    }
    for(const lead of leads){
      const row=elem('tr',undefined,'mk-prospect');
      const name=lead.name||'Unnamed';
      const contact=lead.handle||lead.email;
      const count=fmt(lead.followers);

      const identity=elem('td',undefined,'mk-prospect-identity');
      identity.append(elem('span',name,'mk-name'));
      if(contact){
        const handle=elem('small',contact,'mk-secondary mk-prospect-contact');
        handle.title=contact;
        identity.append(handle);
      }

      const platform=elem('td',lead.platform,'mk-prospect-platform');
      const followers=elem('td',count,'mk-prospect-followers');
      const mobileMeta=elem('span',undefined,'mk-prospect-meta');
      mobileMeta.append(elem('span',lead.platform),elem('span',count+' followers'));
      identity.append(mobileMeta);

      const stageCell=elem('td',undefined,'mk-prospect-stage');
      stageCell.append(elem('span',lead.stage,'mk-stage-label'));
      const followUp=elem('td',undefined,'mk-prospect-followup');
      if(lead.followup){
        const due=lead.followup<=today()&&lead.stage!=='Dormant';
        const date=elem('time',lead.followup);
        date.dateTime=lead.followup;
        followUp.append(elem('span',due?'Follow-up due':'Follow-up','mk-followup-label'),date);
        followUp.classList.toggle('is-due',due);
      }else{
        followUp.classList.add('is-empty');
        followUp.textContent='—';
      }

      const actions=elem('td',undefined,'mk-prospect-actions');
      const buttons=elem('div',undefined,'mk-actions');
      for(const [label,action] of [['Edit',()=>edit(lead.id)],['Draft',()=>draft(lead.id)]]){
        const button=elem('button',label);
        button.type='button';
        button.setAttribute('aria-label',label+' '+name);
        button.addEventListener('click',action);
        buttons.append(button);
      }
      if(lead.url){
        const profile=elem('a','Profile');
        profile.href=lead.url;
        profile.target='_blank';
        profile.rel='noopener noreferrer';
        profile.setAttribute('aria-label','Open '+name+' profile in a new tab');
        buttons.append(profile);
      }
      actions.append(buttons);
      row.append(identity,platform,followers,stageCell,followUp,actions);
      tbody.append(row);
    }
    $('mk-count').textContent=leads.length+' of '+data.leads.length+' records';
  }
  function renderConversations(){
    const select=$('mk-conversation-select'),prior=select.value||selected;
    select.replaceChildren();
    if(!data.leads.length){select.append(new Option('No prospects yet',''));$('mk-conversation-timeline').replaceChildren();return;}
    for(const x of [...data.leads].sort((a,b)=>a.name.localeCompare(b.name)))select.append(new Option(x.name||x.handle||x.id,x.id));
    select.value=data.leads.some(x=>x.id===prior)?prior:data.leads[0].id;
    selected=select.value;
    const root=$('mk-conversation-timeline');root.replaceChildren();
    const records=data.messages.filter(m=>m.lead_id===selected).slice(-100);
    if(!records.length){root.append(elem('p','No messages logged for this creator.','mk-muted'));return;}
    for(const m of records){
      const article=elem('article',undefined,'mk-entry');
      const h=elem('strong',({inbound:'Received',outbound:'Sent manually',note:'Internal note'})[m.type]||'Note');
      const time=elem('small',new Date(m.at).toLocaleString());
      const p=elem('p',clean(m.text,4000));article.append(h,time,p);root.append(article);
    }
  }
  function renderStages(){
    const root=$('mk-stage-bars');root.replaceChildren();
    const max=Math.max(1,...stages.map(s=>data.leads.filter(p=>p.stage===s).length));
    for(const stage of stages){
      const count=data.leads.filter(p=>p.stage===stage).length, row=elem('div',undefined,'mk-stage-row'),
        label=elem('strong',stage),track=elem('div',undefined,'mk-stage-track'),bar=elem('div',undefined,'mk-stage-fill'),value=elem('span',count);
      bar.style.width=(count/max*100)+'%';track.append(bar);row.append(label,track,value);root.append(row);
    }
  }
  function edit(id=''){
    const lead=find(id);
    $('mk-editor-title').textContent=lead?'Edit prospect':'Add prospect';
    $('mk-id').value=lead?.id||'';
    for(const f of fields){const input=$('mk-'+f);if(input)input.value=lead?.[f]??(['stage'].includes(f)?'New':f==='platform'?'Instagram':'');}
    $('mk-delete').hidden=!lead;
    $('mk-profile-details').open=false;
    $('mk-editor').showModal();
  }
  $('mk-profile-details').addEventListener('invalid',event=>{event.currentTarget.open=true;},true);
  function saveLead(ev){
    ev.preventDefault();
    const id=$('mk-id').value,existing=find(id);
    const input={id:id||uid(),created:existing?.created||new Date().toISOString(),updated:new Date().toISOString(),draft:existing?.draft||''};
    for(const f of fields)input[f]=$('mk-'+f).value;
    const row=normalize(input);if(!row.name){notice('Creator name is required.',true);return;}
    if(existing){Object.assign(existing,row);}else data.leads.push(row);
    if(save()){render();$('mk-editor').close();notice('Prospect saved.');}
  }
  function template(lead,type,context){
    const greet=lead.name?('Hi '+lead.name.split(' ')[0]+','):'Hi,';
    const reference=context?'\n\n'+context.trim()+'\n':'';
    const outro='\n\nBest,\nPURE\nsupport@getpurelabs.com';
    if(type==='followup')return greet+'\n\nFollowing up on my note about a potential PURE creator partnership. Would you be open to sharing your media kit or the best contact for collaboration inquiries?'+reference+outro;
    if(type==='reply')return greet+'\n\nThanks for getting back to us. I would be glad to discuss a possible collaboration and learn what placements work best for your audience. Could you share your media kit, audience geography and standard deliverables?'+reference+outro;
    return greet+'\n\nI’m reaching out from PURE. We’re exploring a small number of ongoing creator collaborations, and I’d like to see whether there could be a fit with your content.'+reference+'\n\nAre you currently considering brand partnerships? If so, could you share your media kit or business contact?'+outro;
  }
  function draft(id){
    const lead=find(id);if(!lead)return;
    draftId=id;
    $('mk-draft-target').textContent=[lead.name,lead.handle,lead.platform].filter(Boolean).join(' · ');
    $('mk-draft-type').value='intro';$('mk-draft-context').value='';$('mk-draft-output').value=lead.draft||'';
    $('mk-generate').disabled=!aiAvailable;
    $('mk-generate').textContent=aiAvailable?'Generate AI draft':'AI draft unavailable';
    $('mk-draft-status').textContent=aiAvailable?'AI drafting available. Review all output before sending.':'AI service not configured. Use the editable template.';
    $('mk-draft-dialog').showModal();
  }
  function manualTemplate(){const lead=find(draftId);if(!lead)return;$('mk-draft-output').value=template(lead,$('mk-draft-type').value,$('mk-draft-context').value);$('mk-draft-status').textContent='Editable template generated locally; no message sent.';}
  async function generate(e){
    e.preventDefault();
    const lead=find(draftId);if(!lead)return;
    if(!aiAvailable){manualTemplate();return;}
    const button=$('mk-generate');button.disabled=true;$('mk-draft-status').textContent='Generating…';
    try{
      const response=await endpoint({action:'draft',name:lead.name,handle:lead.handle,niche:lead.niche,notes:lead.notes,platform:lead.platform,type:$('mk-draft-type').value,context:$('mk-draft-context').value,style:data.style});
      $('mk-draft-output').value=response.draft||'';
      $('mk-draft-status').textContent='AI draft ready for your review. It has not been sent.';
    }catch(error){$('mk-draft-status').textContent=error.message+' You can use the template instead.';}
    finally{button.disabled=false;}
  }
  function saveDraft(){
    const lead=find(draftId);if(!lead)return;
    lead.draft=clean($('mk-draft-output').value,6000);
    if(['New','Qualified'].includes(lead.stage))lead.stage='Drafted';
    lead.updated=new Date().toISOString();
    if(save()){render();notice('Draft saved to prospect. Nothing was sent.');$('mk-draft-dialog').close();}
  }
  async function copyDraft(){
    const value=$('mk-draft-output').value;
    if(!value){$('mk-draft-status').textContent='No text to copy.';return;}
    try{await navigator.clipboard.writeText(value);$('mk-draft-status').textContent='Copied. Send manually after review.';}
    catch{$('mk-draft-output').focus();$('mk-draft-output').select();$('mk-draft-status').textContent='Select and copy the text manually.';}
  }
  function download(name,body,contentType){
    const url=URL.createObjectURL(new Blob([body],{type:contentType})),a=elem('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  function cell(value){let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
  function exportCSV(){
    const columns=['name','handle','platform','followers','views','stage','email','followup','url','niche','notes'];
    const csv=[columns.join(','),...data.leads.map(x=>columns.map(f=>cell(x[f])).join(','))].join('\r\n');
    download('PURE-Marketing-Prospects.csv','\ufeff'+csv,'text/csv;charset=utf-8');
  }
  function parseCSV(raw){
    const rows=[];let row=[],current='',inQuotes=false;
    for(let i=0;i<raw.length;i++){
      const c=raw[i];
      if(c==='"'){if(inQuotes&&raw[i+1]==='"'){current+='"';i++;}else inQuotes=!inQuotes;}
      else if(c===','&&!inQuotes){row.push(current);current='';}
      else if((c==='\n'||c==='\r')&&!inQuotes){if(c==='\r'&&raw[i+1]==='\n')i++;row.push(current);if(row.some(s=>s.trim()))rows.push(row);row=[];current='';}
      else current+=c;
    }
    row.push(current);if(row.some(s=>s.trim()))rows.push(row);
    return rows;
  }
  function importCSV(raw){
    const rows=parseCSV(raw.replace(/^\ufeff/,''));if(rows.length<2)throw Error('CSV must have a header and at least one creator.');
    const headers=rows.shift().map(s=>s.trim().toLowerCase().replace(/[^a-z0-9]/g,''));
    const aliases={name:['name','creator','creatorname','full name','account'].map(s=>s.replace(/[^a-z0-9]/g,'')),handle:['handle','username','instagram','ig','instagramhandle'],platform:['platform','primaryplatform','channel'],followers:['followers','followercount','subscribers','audience'],views:['views','averageviews','avgviews','medianviews'],email:['email','businessemail','contactemail'],url:['url','profile','profileurl','contacturl','link'],niche:['niche','category','audienceniche'],notes:['notes','researchnotes','qualificationnotes'],stage:['stage','status'],followup:['followup','nextfollowup']};
    const ix=Object.fromEntries(Object.entries(aliases).map(([f,a])=>[f,headers.findIndex(h=>a.includes(h))]));
    if(ix.name===-1&&ix.handle===-1)throw Error('CSV needs a Name/Creator or Handle column.');
    let added=0;
    for(const row of rows.slice(0,5000)){
      const v={};
      for(const [f,index] of Object.entries(ix))v[f]=index>=0?row[index]||'':'';
      if(!v.name&&!v.handle)continue;
      v.name=v.name||v.handle;
      if(v.followup&&!/^\d{4}-\d{2}-\d{2}$/.test(v.followup))v.followup='';
      if(!v.platform) v.platform='Instagram';
      const candidate=normalize(v);
      const already=data.leads.some(x=>(candidate.handle&&x.handle.toLowerCase()===candidate.handle.toLowerCase())||(candidate.url&&x.url===candidate.url));
      if(!already){data.leads.push(candidate);added++;}
    }
    if(!save())return;render();notice('Imported '+added+' new prospects. Existing matching handles/URLs were skipped.');
  }
  async function fileText(file){if(!file||file.size>5_000_000)throw Error('Choose a file smaller than 5 MB.');return file.text();}

  function renderInstagram(){
    const connected=instagram?.connected===true,configured=instagram?.credentials_configured===true;
    $('mk-ig-connection-badge').textContent=connected?'Connected: @'+(instagram.username||'Instagram'):'Not connected';
    $('mk-ig-settings-status').textContent=connected?'@'+(instagram.username||'Instagram'):'Not connected';
    $('mk-ig-conversation-status').textContent=connected?'Connected: @'+(instagram.username||'Instagram'):'Not connected';
    $('mk-ig-status').textContent=connected?
      '@'+(instagram.username||'Instagram')+(instagram.webhook_subscribed?' · Webhook subscribed':' · Webhook subscription pending'):
      'Connect an Instagram professional account to see messages';
    $('mk-ig-setup-state').textContent=configured?
      'Meta OAuth app credentials detected. Connect your professional account; verify the webhook callback and permissions in Meta Developer Dashboard.':
      'Meta app credentials not yet configured. Add INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET in Vercel Production. Set INSTAGRAM_APP_SECRET and INSTAGRAM_WEBHOOK_VERIFY_TOKEN as Supabase Edge Function secrets for webhook verification. Then open Connect Instagram.';
    $('mk-ig-connect').disabled=!configured;
    $('mk-ig-sync').disabled=!connected;
    $('mk-ig-disconnect').disabled=!connected;
    $('mk-ig-callback').textContent=instagram.callback_url||'Registered URL unavailable';
    $('mk-ig-webhook').textContent=instagram.webhook_url||'https://mqtitxfsdphqbsxhwdma.supabase.co/functions/v1/alta-instagram-webhook';
    const select=$('mk-ig-thread'),prior=select.value;
    const participants=[...new Set(igMessages.map(x=>x.participant_id).filter(Boolean))];
    select.replaceChildren();
    if(!connected)select.append(new Option('Connect Instagram first',''));
    else if(!participants.length)select.append(new Option('No synced conversations yet',''));
    else for(const id of participants)select.append(new Option(participantLabel(id),id));
    if(prior&&participants.includes(prior))select.value=prior;
    const id=select.value;
    const events=igMessages.filter(x=>x.participant_id===id).sort((a,b)=>new Date(a.message_at)-new Date(b.message_at));
    const root=$('mk-ig-messages');root.replaceChildren();
    if(!events.length)root.append(elem('p','No conversation selected. Sync the Instagram inbox or wait for a new incoming DM.','mk-muted'));
    for(const item of events){
      const el=elem('article',undefined,'mk-entry'),
        title=elem('strong',item.direction==='incoming'?participantLabel(item.participant_id):'PURE'),
        date=elem('small',new Date(item.message_at).toLocaleString()),
        body=elem('p',item.body||'[Media message]'),
        id=item.provider_message_id,
        attachments=igMedia[id]||[],
        placeholder=!item.body||/^\[Media (attachment|message)\]$/i.test(item.body),
        hasAttachment=Boolean(item.attachments?.length)||placeholder;
      if(attachments.length&&placeholder)body.textContent='';
      else if(placeholder)body.textContent=igMediaStatus[id]&&igMediaStatus[id]!=='available'?
        'Attachment preview unavailable from Meta ('+igMediaStatus[id]+').' : 'Loading attachment…';
      el.append(title,date,body);
      const retry=()=>{
        igMediaChecked.delete(id);delete igMedia[id];delete igMediaStatus[id];renderInstagram();
      };
      for(const media of attachments){
        try{
          const u=new URL(media.url);
          if(u.protocol!=='https:'||u.username||u.password)continue;
          if(media.type==='image'){
            const link=document.createElement('a');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';
            const img=document.createElement('img');img.src=/^data:image\/(?:jpeg|png|webp|gif|avif);base64,[a-z0-9+/=]+$/i.test(media.data_url||'')?media.data_url:u.href;
            img.alt='Instagram image attachment';img.loading='lazy';img.referrerPolicy='no-referrer';img.className='mk-ig-media-image';
            img.addEventListener('error',()=>{link.replaceChildren(elem('span','Preview unavailable — open attachment'));const button=elem('button','Retry preview','mk-button mk-outline');button.type='button';button.addEventListener('click',retry);el.append(button);});
            link.append(img);el.append(link);
          }else if(media.type==='video'||media.type==='audio'){
            const player=document.createElement(media.type);player.src=u.href;player.controls=true;player.preload='metadata';player.className='mk-ig-media-player';el.append(player);
            const link=elem('a','Open attachment in a new tab');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';el.append(link);
          }else{
            const link=document.createElement('a');link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open Instagram attachment';el.append(link);
          }
        }catch{}
      }
      if(hasAttachment&&!attachments.length&&igMediaChecked.has(id)){
        const button=elem('button','Retry attachment','mk-button mk-outline');button.type='button';button.addEventListener('click',retry);el.append(button);
      }
      root.append(el);
    }
    const latest=events.filter(x=>x.direction==='incoming').at(-1);
    const canReply=connected&&Boolean(latest)&&Date.now()-Date.parse(latest.message_at)<24*3600000;
    $('mk-ig-reply').disabled=!canReply;
    $('mk-ig-send').disabled=!canReply;
    $('mk-ig-reply').placeholder=canReply?'Write a manual reply…':'Reply available only during the standard messaging window after an inbound DM';
    if(connected)void loadSelectedMedia(events);
  }
  async function loadSelectedMedia(events){
    if(igMediaLoading)return;
    const candidates=events.filter(m=>(Boolean(m.attachments?.length)||!m.body||/^\[Media (attachment|message)\]$/i.test(m.body||''))&&!igMedia[m.provider_message_id]?.length&&!igMediaChecked.has(m.provider_message_id)).slice(-12).reverse();
    if(!candidates.length)return;
    igMediaLoading=true;
    const selected=$('mk-ig-thread').value;
    try{
      for(const item of candidates){
        igMediaChecked.add(item.provider_message_id);
        try{
          const result=await endpoint({action:'instagram_media',message_id:item.provider_message_id});
          igMediaStatus[item.provider_message_id]=result.status||'unavailable';
          if(Array.isArray(result.media)&&result.media.length)igMedia[item.provider_message_id]=result.media;
        }catch(err){igMediaStatus[item.provider_message_id]='lookup_failed';notice('Instagram media lookup: '+err.message,true);}
      }
    }finally{
      igMediaLoading=false;
      if($('mk-ig-thread').value===selected)renderInstagram();
    }
  }
  async function refreshInstagram(sync=false){
    try{
      $('mk-ig-status').textContent=sync?'Syncing recent Instagram conversations…':'Refreshing account status…';
      if(sync){
        const result=await endpoint({action:'instagram_sync'});
        rememberIgProfiles(result.participant_profiles);
        igMedia={};igMediaStatus={};
        igMediaChecked.clear();
        const mediaStatus=result.media_diagnostics;
        if(mediaStatus?.unavailable)notice('Instagram media: '+mediaStatus.resolved+' attachments resolved; '+mediaStatus.unavailable+' unavailable from Meta. Older media may have expired.',true);
        const lookup=result.profile_lookup;
        if(lookup&&lookup.unresolved)notice('Instagram usernames: '+lookup.resolved+' resolved, '+lookup.unresolved+' unavailable. Lookup HTTP status counts: '+JSON.stringify(lookup.failures||{}),true);
      }
      const status=await endpoint();
      instagram=status.instagram||{connected:false};
      igMessages=Array.isArray(status.instagram_messages)?status.instagram_messages:[];
      renderInstagram();if(!sync)notice('Instagram account and messages refreshed.');
    }catch(err){notice(err.message,true);renderInstagram();}
  }

  async function loadMobileFunnel(){
    const status=$('mk-mobile-status'), table=$('mk-mobile-results'), rows=$('mk-mobile-rows');
    if(!status||!table||!rows)return;
    const epoch=workspaceEpoch;
    status.textContent='Loading mobile checkout figures…';table.hidden=true;rows.replaceChildren();
    const ratio=(count,total)=>total>0?new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:1}).format(count/total):'—';
    try{
      const result=await endpoint(undefined,'/api/customer-config?mobile_funnel=report');
      if(epoch!==workspaceEpoch)return;
      for(const [browser,label] of [['iphone_safari','iPhone Safari'],['android_chrome','Android Chrome']]){
        const count=result.rows.find(row=>row.browser===browser);
        if(!count)continue;
        const row=elem('tr'), name=elem('th',label);
        name.scope='row';row.append(name);
        for(const cell of [fmt(count.carts),fmt(count.checkouts),fmt(count.paid),ratio(count.checkouts,count.carts),ratio(count.paid,count.checkouts)])row.append(elem('td',cell));
        rows.append(row);
      }
      table.hidden=false;status.textContent=result.rows.some(row=>Number(row.carts)||Number(row.checkouts))?'':'No mobile checkout data yet.';
    }catch(err){if(epoch===workspaceEpoch)status.textContent=err.message;}
  }

  function switchPanel(name){
    $('mk-section-select').value=name;
    $('mk-pipeline-overview').hidden=name!=='pipeline';
    for(const panel of ['pipeline','conversations','instagram','insights','settings'])$('mk-panel-'+panel).hidden=panel!==name;
    if(name==='insights')void loadMobileFunnel();
  }

  window.PureAdminAuth.bindForm({
    form:$('mk-login-form'), heading:$('mk-login-heading'), description:$('mk-login-description'),
    status:$('mk-login-status'), error:$('mk-login-error'),
    workspace:'marketing', onAuthenticated:login
  });
  $('mk-logout').addEventListener('click',async()=>{
    try{await window.PureAdminAuth.logout();showLogin('Logged out.');}
    catch(err){notice(err.message,true);}
  });
  window.addEventListener('pure-admin-auth-change',event=>{if(!event.detail.authenticated)showLogin();else if(!loggedIn)login();});
  $('mk-section-select').addEventListener('change',event=>switchPanel(event.currentTarget.value));
  $('mk-add-button').addEventListener('click',()=>edit());
  $('mk-lead-form').addEventListener('submit',saveLead);
  $('mk-editor-close').addEventListener('click',()=>$('mk-editor').close());
  $('mk-delete').addEventListener('click',()=>{
    const id=$('mk-id').value,lead=find(id);
    if(lead&&confirm('Delete '+lead.name+' and related notes? This cannot be undone.')){
      data.leads=data.leads.filter(x=>x.id!==id);
      data.messages=data.messages.filter(x=>x.lead_id!==id);
      if(save()){render();$('mk-editor').close();notice('Prospect deleted.');}
    }
  });
  filterToggle.addEventListener('click', () => {
    prospectFilters.hidden = !prospectFilters.hidden;
    filterToggle.setAttribute('aria-expanded', String(!prospectFilters.hidden));
  });
  for(const id of ['mk-search','mk-filter','mk-sort'])$(id).addEventListener(id==='mk-search'?'input':'change',renderLeads);
  $('mk-conversation-select').addEventListener('change',()=>{selected=$('mk-conversation-select').value;renderConversations();});
  $('mk-message-form').addEventListener('submit',e=>{
    e.preventDefault();const lead_id=$('mk-conversation-select').value,text=clean($('mk-message-text').value,4000);
    if(!lead_id||!text)return;
    data.messages.push({id:uid(),lead_id,type:$('mk-message-type').value,text,at:new Date().toISOString()});
    const lead=find(lead_id);
    if(lead&&$('mk-message-type').value==='inbound'&&!['Partner','Negotiating'].includes(lead.stage))lead.stage='Replied';
    if(lead&&$('mk-message-type').value==='outbound'&&['New','Qualified','Drafted'].includes(lead.stage))lead.stage='Contacted';
    if(lead)lead.updated=new Date().toISOString();
    if(save()){$('mk-message-text').value='';render();notice('Conversation event recorded manually.');}
  });
  $('mk-draft-close').addEventListener('click',()=>$('mk-draft-dialog').close());
  $('mk-draft-form').addEventListener('submit',generate);
  $('mk-template').addEventListener('click',manualTemplate);
  $('mk-copy').addEventListener('click',copyDraft);
  $('mk-mark-drafted').addEventListener('click',saveDraft);
  $('mk-save-settings').addEventListener('click',()=>{data.style=clean($('mk-style').value,2000);if(save())notice('Brand voice saved for future drafting.');});
  $('mk-export-csv').addEventListener('click',exportCSV);
  $('mk-export-json').addEventListener('click',()=>download('PURE-Marketing-Backup.json',JSON.stringify(data,null,2),'application/json'));
  $('mk-import-button').addEventListener('click',()=>$('mk-import-csv').click());
  $('mk-import-csv').addEventListener('change',async e=>{
    try{importCSV(await fileText(e.target.files?.[0]));}catch(err){notice(err.message,true);}finally{e.target.value='';}
  });
  $('mk-import-json').addEventListener('change',async e=>{
    try{
      const raw=JSON.parse(await fileText(e.target.files?.[0]));
      if(!Array.isArray(raw.leads))throw Error('Backup must contain a leads array.');
      if(!confirm('Restore this backup? It will replace all browser-local marketing data.'))return;
      data={leads:raw.leads.slice(0,5000).map(normalize),messages:Array.isArray(raw.messages)?raw.messages.slice(-10000):[],style:clean(raw.style,2000)||original.style};
      if(save()){render();notice('Backup restored.');}
    }catch(err){notice(err.message,true);}finally{e.target.value='';}
  });

  $('mk-ig-thread').addEventListener('change',renderInstagram);
  $('mk-ig-connect').addEventListener('click',async()=>{
    try{
      const result=await endpoint({action:'instagram_connect'});
      if(result.authorization_url)location.assign(result.authorization_url);
    }catch(err){notice(err.message,true);}
  });
  $('mk-ig-sync').addEventListener('click',()=>refreshInstagram(true));
  $('mk-ig-disconnect').addEventListener('click',async()=>{
    if(!confirm('Disconnect this Instagram account and delete its stored inbox history?'))return;
    try{await endpoint({action:'instagram_disconnect'});await refreshInstagram();notice('Instagram disconnected.');}catch(err){notice(err.message,true);}
  });
  $('mk-ig-send').addEventListener('click',async()=>{
    const recipient_id=$('mk-ig-thread').value,message=$('mk-ig-reply').value.trim();
    if(!recipient_id||!message)return;
    if(!confirm('Send this exact reply through the connected Instagram account?'))return;
    $('mk-ig-send').disabled=true;
    try{
      await endpoint({action:'instagram_send',recipient_id,message});
      $('mk-ig-reply').value='';await refreshInstagram();notice('Instagram confirmed the reply was sent.');
    }catch(err){notice(err.message,true);renderInstagram();}
  });
})();
