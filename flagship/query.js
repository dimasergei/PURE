(() => {
  'use strict';
  const main=document.getElementById('pure-query-main'),store=window.Flagship;
  if(!main||main.dataset.fqReady)return;
  main.dataset.fqReady='true';
  const get=selector=>main.querySelector(selector);
  const all=selector=>Array.from(main.querySelectorAll(selector));
  const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
  function dialog(button,title) {
    const modal=document.createElement('dialog');
    if(typeof modal.showModal!=='function')return null;
    modal.className='fq-dialog';modal.setAttribute('aria-labelledby','fq-modal-title');
    const bar=node('header'),h=node('h2',title),close=node('button','Close');
    close.type='button';close.addEventListener('click',()=>modal.close());h.id='fq-modal-title';
    bar.append(h,close);modal.append(bar);
    modal.addEventListener('close',()=>{modal.remove();if(button.isConnected)button.focus({preventScroll:true});},{once:true});
    modal.addEventListener('click',e=>{if(e.target!==modal)return;const box=modal.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)modal.close();});
    document.body.append(modal);return {modal,close};
  }
  const selectionKey='pure-finder-compare-v1';
  function selected(){
    try{const rows=JSON.parse(sessionStorage.getItem(selectionKey)||'[]');return Array.isArray(rows)?rows.filter(row=>store?.product(row?.id)?.variants.some(v=>v.size===row.size)).slice(0,4):[];}
    catch{return [];}
  }
  let compared=selected();
  function sync(){
    for(const box of all('[data-fq-compare]')){
      const card=box.closest('[data-fq-id]');
      box.checked=compared.some(row=>row.id===card.dataset.fqId&&row.size===card.dataset.fqSize);
    }
    const bar=get('[data-fq-compare-bar]');
    if(bar){bar.hidden=!compared.length;get('[data-fq-count]').textContent=compared.length+' selected';}
    try{sessionStorage.setItem(selectionKey,JSON.stringify(compared));}catch{}
  }
  function compare(button) {
    const opened=dialog(button,'Compare selections');if(!opened)return;
    const list=node('div');list.className='fq-compare-list';
    for(const row of compared){
      const product=store.product(row.id),v=product.variants.find(v=>v.size===row.size);
      const card=node('article'),h=node('h3'),url=node('a',product.name),img=node('img');
      url.href='/product/'+encodeURIComponent(row.id)+'?size='+encodeURIComponent(v.size);
      img.alt='';img.width=68;img.height=82;img.src=(store.thumbnail||store.image)(product,v.size);h.append(url);
      const price=node('strong',store.money(v.price)+' / unit');
      const meta=node('p',v.size+' · '+product.group),description=node('p',product.blurb);
      card.append(img,h,price,meta,description);list.append(card);
    }
    opened.modal.append(list);opened.modal.showModal();opened.close.focus({preventScroll:true});
  }
  function preview(button){
    const record=button.closest('.fq-report');
    const sources=Array.from(record.querySelectorAll('a[data-fq-document]')).filter(a=>{const u=new URL(a.href);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password;});
    if(!sources.length)return;
    const opened=dialog(button,record.querySelector('h3').textContent.trim());
    if(!opened){location.assign(sources[0].href);return;}
    const links=node('div');links.className='fq-preview-links';
    for(const a of sources)links.append(a.cloneNode(true));
    opened.modal.append(links);
    if(button.dataset.fqPreview==='images'){
      const stack=node('div');stack.className='fq-report-sheets';
      sources.forEach((a,i)=>{const img=node('img');img.src=a.href;img.alt='Report sheet '+(i+1)+' for '+record.querySelector('h3').textContent.trim();img.setAttribute('referrerpolicy','no-referrer');if(i)img.loading='lazy';stack.append(img);});
      opened.modal.append(stack);
    }else{
      const frame=node('iframe');frame.src=sources[0].href;frame.setAttribute('referrerpolicy','no-referrer');
      frame.title='Original laboratory report for '+record.querySelector('h3').textContent.trim();
      opened.modal.append(frame);
    }
    opened.modal.showModal();opened.close.focus({preventScroll:true});
  }
  for(const el of all('[data-fq-enhance]'))if(store||el.hasAttribute('data-fq-preview'))el.hidden=false;
  sync();
  main.addEventListener('change',e=>{
    const box=e.target.closest('[data-fq-compare]');if(!box||!store)return;
    const card=box.closest('[data-fq-id]'),id=card.dataset.fqId,size=card.dataset.fqSize;
    compared=compared.filter(row=>row.id!==id||row.size!==size);
    if(box.checked){
      if(compared.length===4)store.toast('Compare up to four selections.');
      else compared.push({id,size});
    }
    sync();
  });
  main.addEventListener('click',e=>{
    const button=e.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-fq-preview')){preview(button);return;}
    if(!store)return;
    if(button.hasAttribute('data-fq-add')){
      const card=button.closest('[data-fq-id]');
      try{store.add({id:card.dataset.fqId,size:card.dataset.fqSize,qty:1},{open:true});}
      catch(error){store.toast(error.message);}
    }else if(button.hasAttribute('data-fq-show-compare'))compare(button);
    else if(button.hasAttribute('data-fq-clear')){compared=[];sync();get('.fq-product input')?.focus({preventScroll:true});}
  });
})();
