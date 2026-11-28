/* PURE admin experience: structural layout, not a theme-only override.
 * Preserves original element IDs, controls, handlers, and hidden-view semantics.
 */
(() => {
  'use strict';
  const el=(tag,cls,html)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(html!==undefined)node.innerHTML=html;return node;};
  const isOrders=Boolean(document.getElementById('orders-view'));
  const isMarketing=Boolean(document.getElementById('mk-app'));
  const isInventory=Boolean(document.getElementById('iv-app'));
  if(!isOrders&&!isMarketing&&!isInventory)return;

  function authLayout(){
    const login=document.getElementById(isOrders?'login-view':'mk-login');
    if(!login||login.dataset.apEnhanced)return;
    login.dataset.apEnhanced='true';
    login.classList.add('ap-auth-layout');
    const contents=el('div','ap-auth-content');
    while(login.firstChild)contents.append(login.firstChild);
    const left=el('aside','ap-auth-visual');
    left.setAttribute('aria-label','PURE secure business workspace');
    const logo=el('div','ap-auth-symbol');
    const img=document.createElement('img');
    img.src='/favicon-pure-96.png?v=20261117b';
    img.alt='';
    img.width=76;
    img.height=76;
    logo.append(img);
    const title=el('div','ap-auth-message');
    title.append(el('div','ap-auth-overline','PRIVATE WORKSPACE'));
    title.append(el('h2','ap-auth-hero-title','One focused place<br>to run what matters.'));
    title.append(el('p','ap-auth-hero-copy','Your account, your workspace. Keep daily operations organized in one place.'));
    const bottom=el('div','ap-auth-bottom');
    bottom.append(el('span','ap-auth-bottom-brand pure-wordmark','PURE'));
    bottom.append(el('span','ap-auth-bottom-status','PRIVATE WORKSPACE'));
    left.append(logo,title,bottom);
    const main=el('div','ap-auth-form-panel');
    main.append(el('div','ap-auth-form-eyebrow','PURE / ADMINISTRATION'));
    main.append(contents);
    login.append(left,main);
  }

  function accountPanel(sidebar){
    const panel=el('section','ap-account');
    panel.setAttribute('aria-label','Signed-in account');
    const identity=el('div','ap-account-identity');
    const name=el('span','ap-account-name');
    const role=el('span','ap-account-role');
    const reset=el('button','ap-account-reset','Reset password');
    reset.type='button';
    const status=el('p','ap-account-status');
    status.setAttribute('role','status');status.hidden=true;
    identity.append(name,role);panel.append(identity,reset,status);
    const nav=sidebar.querySelector('.admin-nav');
    if(nav)nav.after(panel);else sidebar.append(panel);
    function render(){
      const auth=window.PureAdminAuth;
      panel.hidden=!auth?.authenticated;
      name.textContent=auth?.username||'';
      role.textContent=auth?.role||'';
      for(const label of document.querySelectorAll('.admin-brand-label,.ap-top-admin-label'))label.textContent=auth?.role||'Admin';
      const footer=sidebar.querySelector('.ap-sidebar-footer span:last-child');
      if(footer)footer.textContent=auth?.role==='TEAM'?'PRIVATE TEAM ACCESS':'PRIVATE ADMIN ACCESS';
      if(!auth?.authenticated){status.hidden=true;status.textContent='';}
    }
    reset.addEventListener('click',async()=>{
      const auth=window.PureAdminAuth;if(!auth?.authenticated)return;
      reset.disabled=true;status.hidden=true;
      try{
        const result=await auth.requestSetup(auth.username,isInventory?'inventory':isMarketing?'marketing':'orders');
        status.textContent=result.message||'A password link has been sent to your registered email.';
      }catch(error){status.textContent=error.message;}
      finally{reset.disabled=false;status.hidden=false;}
    });
    window.addEventListener('pure-admin-auth-change',render);
    render();
  }

  function mobileNav(root, sidebar, body, toggle){
    const backdrop=el('button','ap-nav-backdrop');
    backdrop.type='button';
    backdrop.setAttribute('aria-label','Close admin navigation');
    root.append(backdrop);
    const mobile=window.matchMedia?.('(max-width: 840px)');
    const dismiss=el('button','ap-nav-dismiss','Close');
    dismiss.type='button';
    sidebar.prepend(dismiss);
    if(!sidebar.id)sidebar.id=isOrders?'orders-navigation':root.id+'-navigation';
    toggle.setAttribute('aria-controls',sidebar.id);
    backdrop.tabIndex=-1;

    function setOpen(requested, returnFocus=false){
      const open=Boolean(requested && mobile?.matches);
      root.classList.toggle('ap-navigation-open',open);
      toggle.setAttribute('aria-expanded',String(open));
      sidebar.inert=Boolean(mobile?.matches && !open);
      body.inert=open;
      if(open)dismiss.focus();
      else if(returnFocus && mobile?.matches)toggle.focus();
    }
    toggle.onclick=()=>setOpen(true);
    backdrop.onclick=dismiss.onclick=()=>setOpen(false,true);
    sidebar.addEventListener('click',event=>{
      if(event.target.closest('.admin-nav-link, .admin-utilities button'))setOpen(false,true);
    });
    sidebar.addEventListener('keydown',event=>{
      if(!root.classList.contains('ap-navigation-open'))return;
      if(event.key==='Escape'){
        event.preventDefault();
        setOpen(false,true);
      }else if(event.key==='Tab'){
        const controls=[...sidebar.querySelectorAll('button:not(:disabled),a[href]')].filter(node=>node.getClientRects().length);
        const first=controls[0],last=controls[controls.length-1];
        if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
        if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
      }
    });
    window.addEventListener('pure-admin-auth-change',event=>{if(!event.detail?.authenticated)setOpen(false);});
    mobile?.addEventListener('change',()=>setOpen(false));
    setOpen(false);
  }

  function workspaceLayout(){
    const root=document.getElementById(isOrders?'orders-view':isMarketing?'mk-app':'iv-app');
    if(root.dataset.apEnhanced)return;
    root.dataset.apEnhanced='true';
    root.classList.add('ap-workspace',isOrders?'ap-workspace-orders':isMarketing?'ap-workspace-marketing':'ap-workspace-inventory');
    const sidebar=root.querySelector(':scope > .admin-brandbar');
    if(!sidebar)return;
    const body=isInventory?root.querySelector('.ap-workspace-body'):el('div','ap-workspace-body');
    if(!isInventory){
      for(const node of [...root.children]){
        if(node!==sidebar)body.append(node);
      }
      sidebar.classList.add('ap-workspace-sidebar');
      sidebar.setAttribute('aria-label','PURE administration navigation');
      root.append(sidebar,body);
      const originalNav=sidebar.querySelector('.admin-nav');
      if(originalNav){
        originalNav.before(el('p','ap-sidebar-eyebrow','WORKSPACE'));
        originalNav.classList.add('ap-primary-nav');
        for(const link of originalNav.querySelectorAll('.admin-nav-link')){
          if(link.textContent.trim()==='Orders')link.dataset.apIcon='orders';
          if(link.textContent.trim()==='Marketing')link.dataset.apIcon='marketing';
        }
      }
      sidebar.querySelector('.admin-header-left')?.classList.add('ap-sidebar-brand');
      const utilities=sidebar.querySelector('.admin-utilities');
      if(utilities){
        utilities.classList.add('ap-sidebar-tools');
        sidebar.append(utilities);
      }
      sidebar.append(el('div','ap-sidebar-footer','<span class="ap-status-dot" aria-hidden="true"></span><span>PRIVATE ADMIN ACCESS</span>'));
    }
    const top=el('div','ap-workspace-topbar');
    const context=el('div','ap-workspace-context');
    const logo=el('span','ap-top-wordmark pure-wordmark','PURE');
    context.append(logo,el('span','ap-top-admin-label','Admin'));
    const site=el('a','ap-workspace-store-link','Storefront');
    site.href='/';
    site.setAttribute('aria-label','Open PURE storefront');
    const toggle=el('button','ap-sidebar-toggle');
    toggle.type='button';
    toggle.setAttribute('aria-label','Open admin navigation');
    const icon=el('span','orders-menu-icon');
    icon.setAttribute('aria-hidden','true');
    toggle.append(icon);
    top.append(toggle,context,site);
    body.prepend(top);
    accountPanel(sidebar);
    mobileNav(root,sidebar,body,toggle);
    const pageHead=body.querySelector(isOrders?'.admin-section-heading':isMarketing?'.mk-title':'.iv-title');
    if(pageHead){
      pageHead.classList.add('ap-page-intro');
    }
    if(isOrders)ordersWorkarea(body);
    if(isMarketing)marketingWorkarea(body);
  }
  function ordersWorkarea(body){
    const section=body.querySelector('#admin-orders-section');
    const hub=section?.querySelector('#fulfillment-hub');
    if(!hub)return;
    const surface=el('section','ap-orders-console');
    surface.setAttribute('aria-label','Order queue');
    section.insertBefore(surface,hub);
    surface.append(hub);
    section.classList.add('ap-orders-section');
  }
  function marketingWorkarea(body){
    const nav=body.querySelector('.mk-section-picker');
    if(!nav)return;
    const panels=[...body.querySelectorAll(':scope > .mk-panel')];
    const area=el('section','ap-marketing-workarea');
    area.setAttribute('aria-label','Marketing workspace tools');
    nav.before(area);
    area.append(nav);
    const content=el('div','ap-marketing-panel-container');
    area.append(content);
    for(const p of panels)content.append(p);
    const score=body.querySelector('.mk-metrics');
    if(score){
      score.classList.add('ap-marketing-overview');
      const names=['Tracked profiles','Outreach recorded','Responses recorded','Need attention'];
      for(const [i,card] of [...score.children].entries()){
        card.classList.add('ap-metric');
        card.dataset.apMetric=String(i+1).padStart(2,'0');
        const hint=card.querySelector('small');
        if(hint)hint.textContent=names[i]||hint.textContent;
      }
    }
  }
  function init(){
    if(!isInventory)authLayout();
    workspaceLayout();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
