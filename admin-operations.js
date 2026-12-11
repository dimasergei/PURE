(() => {
 'use strict';
 const $=id=>document.getElementById(id),make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e;};
 let password='',offset=0,reviewOffset=0,hasMore=false,rows=[],tab='requests',busy=false;
 const endpoint='/api/customer-config';
 const date=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString():'Unknown date';};
 async function api(view,body,params={}){const q=new URLSearchParams({admin_operations:view,...params});const r=await fetch(endpoint+'?'+q,{method:body?'POST':'GET',cache:'no-store',headers:{'x-admin-password':password,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok){if(r.status===401)logout();throw Error(data.error||'Operations request failed.');}return data;}
 function logout(){password='';$('ops-password').value='';$('ops-content').hidden=true;$('ops-login').hidden=false;$('ops-detail').close();$('ops-requests').replaceChildren();$('ops-review-list').replaceChildren();reviewOffset=0;$('ops-detail-content').replaceChildren();$('ops-events').replaceChildren();$('ops-reply').value='';$('ops-note').value='';rows=[];$('ops-status').textContent='Logged out.';}
 async function load(){if(busy)return;busy=true;$('ops-status').textContent='Loading…';try{if(tab==='readiness')await readiness();else if(tab==='reviews')await reviews();else await inbox();$('ops-status').textContent='Updated '+new Date().toLocaleTimeString()+'.';}catch(e){$('ops-status').textContent=e.message;}finally{busy=false;}}
 async function inbox(){const data=await api('requests',null,{offset:String(offset),status:$('ops-filter-status').value,kind:$('ops-filter-kind').value});rows=Array.isArray(data.requests)?data.requests:[];hasMore=data.has_more===true;const body=$('ops-requests');body.replaceChildren();if(!rows.length){const tr=make('tr'),td=make('td','No requests match this view.');td.colSpan=6;tr.append(td);body.append(tr);}for(const row of rows){const tr=make('tr'),ref=make('td','REQ-'+row.id.toUpperCase());ref.append(make('small',date(row.created_at)));const customer=make('td',row.customer_name);customer.append(make('small',row.customer_email));const type=make('td',row.kind);type.append(make('small',row.status));const delivery=make('td',row.email_status);delivery.append(make('small',row.email_attempts+' attempt(s)'));const action=make('td'),button=make('button','Open');button.type='button';button.addEventListener('click',()=>detail(row.id));action.append(button);tr.append(ref,customer,type,delivery,make('td',row.assigned_to||'Unassigned'),action);body.append(tr);}$('ops-list-count').textContent=(data.total??'Unknown')+' matching requests · showing '+(rows.length?offset+1:0)+'–'+(offset+rows.length);$('ops-prev').disabled=offset===0;$('ops-next').disabled=!hasMore;}
 async function detail(id){$('ops-detail-status').textContent='Loading request…';$('ops-detail-content').replaceChildren();$('ops-events').replaceChildren();if(!$('ops-detail').open)$('ops-detail').showModal();try{const data=await api('detail',null,{id}),r=data.request;$('ops-request-id').value=r.id;$('ops-request-version').value=r.version;$('ops-detail-title').textContent=r.kind+' request';$('ops-new-status').value=r.status;$('ops-assigned').value=r.assigned_to||'';$('ops-reply').value=r.public_reply||'';$('ops-note').value='';const root=$('ops-detail-content');root.append(make('p','REQ-'+r.id.toUpperCase()),make('p',r.customer_name+' · '+r.customer_email),make('p','Received '+date(r.created_at)+' · notification '+r.email_status),make('pre',r.payload.message||''));if(r.payload.items?.length){const list=make('ul');for(const x of r.payload.items)list.append(make('li',x.name+' · '+x.size+' × '+x.quantity+' · USD '+(x.unit_price_cents/100).toFixed(2)+' per unit'));root.append(list);}root.append(make('p','Organization: '+(r.payload.organization||'Not provided')+' · Country: '+(r.payload.country||'Not provided')));$('ops-reply-email').href='mailto:'+encodeURIComponent(r.customer_email)+'?subject='+encodeURIComponent('Re: PURE '+r.kind+' request REQ-'+r.id.toUpperCase());$('ops-retry').disabled=['accepted','sending','needs_review'].includes(r.email_status)||r.status==='spam';for(const e of data.events||[]){const box=make('div');box.className='ops-event';box.append(make('strong',e.kind+' · '+date(e.created_at)),make('p',e.actor_reference),make('pre',JSON.stringify(e.details,null,2)));$('ops-events').append(box);}$('ops-detail-status').textContent=r.email_status==='needs_review'?'Automatic resend is stopped: the provider idempotency window or retry limit was reached. Reconcile the original delivery before taking further action.':'';}catch(e){$('ops-detail-status').textContent=e.message;}}
 async function reviews(){
  const filter=$('ops-review-filter').value;
  const result=await api('product_reviews',null,{status:filter,offset:String(reviewOffset)});
  const list=$('ops-review-list');
  list.replaceChildren();
  if(!result.reviews.length)list.append(make('p','No reviews in this view.'));
  $('ops-review-prev').disabled=reviewOffset===0;
  $('ops-review-next').disabled=!result.has_more;
  for(const row of result.reviews){
   const card=make('article');card.className='ops-requirement';
   card.append(make('h3',row.product_id+' · '+row.rating+' out of 5'),make('p',row.feedback),make('small',date(row.created_at)));
   if(row.nickname)card.append(make('p','Public nickname · '+row.nickname));
   if(row.headline)card.append(make('h4',row.headline));
   if(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(row.photo||'')){
    const image=make('img');image.alt='Submitted review photo';image.src=row.photo;image.style.maxWidth='100%';card.append(image);
   }
   const controls=make('div');controls.className='ops-toolbar';
   for(const [state,label] of [['approved','Publish'],['rejected','Reject']]){
    if(row.status===state)continue;
    const button=make('button',label);button.type='button';
    button.onclick=async()=>{
     for(const action of controls.querySelectorAll('button'))action.disabled=true;
     try{await api('product_reviews',{action:'moderate_product_review',id:row.id,previous:row.status,status:state});await load();}
     catch(error){$('ops-status').textContent=error.message;for(const action of controls.querySelectorAll('button'))action.disabled=false;}
    };
    controls.append(button);
   }
   card.append(controls);list.append(card);
  }
 }
 $('ops-review-filter').onchange=()=>{reviewOffset=0;load();};
 $('ops-review-prev').onclick=()=>{reviewOffset=Math.max(0,reviewOffset-25);load();};
 $('ops-review-next').onclick=()=>{reviewOffset+=25;load();};
 async function readiness(){const data=await api('readiness'),cards=$('ops-observations');cards.replaceChildren();for(const [label,value] of Object.entries(data.observations||{})){const box=make('div');box.className='ops-card';box.append(make('strong',value.available?value.count:'Unknown'),make('span',label.replace(/_/g,' ')));cards.append(box);}const reqs=$('ops-requirements');reqs.replaceChildren();for(const item of data.requirements||[]){const article=make('article');article.className='ops-requirement';const state=make('span',item.state.replace(/_/g,' '));state.className='ops-state';article.append(state,make('h3',item.title),make('p','Owner: '+item.owner),make('p',item.next),make('small','Complete when: '+item.done_when));reqs.append(article);}const conf=make('p','Configuration present: database '+data.configuration.database+' · email transport '+data.configuration.email_transport+' · rate limiter '+data.configuration.rate_limiter+'. Presence is not a delivery or payment test.');conf.className='ops-notice';reqs.prepend(conf);}
 $('ops-login').addEventListener('submit',async e=>{e.preventDefault();password=$('ops-password').value;$('ops-password').value='';$('ops-login').hidden=true;$('ops-content').hidden=false;await load();});
 $('ops-logout').onclick=logout;$('ops-refresh').onclick=load;$('ops-close').onclick=()=>$('ops-detail').close();
 $('ops-filters').onsubmit=e=>{e.preventDefault();offset=0;load();};$('ops-prev').onclick=()=>{offset=Math.max(0,offset-25);load();};$('ops-next').onclick=()=>{offset+=25;load();};
 for(const [id,value] of [['ops-inbox-tab','requests'],['ops-readiness-tab','readiness'],['ops-reviews-tab','reviews']])$(id).onclick=()=>{tab=value;$('ops-inbox').hidden=tab!=='requests';$('ops-readiness').hidden=tab!=='readiness';$('ops-reviews').hidden=tab!=='reviews';for(const [button,key] of [['ops-inbox-tab','requests'],['ops-readiness-tab','readiness'],['ops-reviews-tab','reviews']])$(button).setAttribute('aria-pressed',String(tab===key));load();};
 $('ops-update').onsubmit=async e=>{e.preventDefault();const button=$('ops-update').querySelector('[type="submit"]');button.disabled=true;$('ops-detail-status').textContent='Saving…';try{await api('write',{action:'update_request',request_id:$('ops-request-id').value,version:Number($('ops-request-version').value),status:$('ops-new-status').value,note:$('ops-note').value,assigned_to:$('ops-assigned').value,public_reply:$('ops-reply').value});await detail($('ops-request-id').value);$('ops-detail-status').textContent='Saved. Customer-visible response is posted to the verified account; no separate reply email sent.';await load();}catch(e){$('ops-detail-status').textContent=e.message;}finally{button.disabled=false;}};
 $('ops-retry').onclick=async()=>{const b=$('ops-retry');b.disabled=true;try{const data=await api('write',{action:'retry_request_email',request_id:$('ops-request-id').value});await detail($('ops-request-id').value);$('ops-detail-status').textContent='Notification state: '+data.email_status;}catch(e){$('ops-detail-status').textContent=e.message;}finally{await load();}};
 $('ops-export').onclick=()=>{const cell=v=>'"'+String(v??'').replace(/^[=+@\-]/,'\'$&').replace(/"/g,'""')+'"';const fields=['id','created_at','kind','customer_name','customer_email','status','assigned_to','email_status'];const csv=[fields.join(','),...rows.map(r=>fields.map(k=>cell(r[k])).join(','))].join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=make('a');a.href=url;a.download='PURE-requests-page.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
})();
