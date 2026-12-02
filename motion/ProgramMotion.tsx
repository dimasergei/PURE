'use client';
import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {animate,LayoutGroup,motion,useReducedMotion} from 'framer-motion';
import './programs.css';

type Product={id:string;name:string;variants:{size:string;price:number}[]};
type Tier={min:number;bps:number};
type DraftLine={id:string;size:string;qty:number};
type Store={
  product:(id:string)=>Product|undefined;
  image:(p:Product,size:string)=>string;
  money:(usd:number)=>string;
  read:(key:string,fallback:DraftLine[])=>DraftLine[];
  normalizeLines:(data:DraftLine[])=>DraftLine[];
};
type Domain=Window & {
  AltaStore?:Store;
  PureQuantityPricing?:{TIERS:Tier[];bulkDiscountCents:(gross:number,units:number)=>number};
  AltaWorkspace?:{addCalculatorSelection?:(id:string,size:string,quantity:number)=>void};
  AltaLocale?:{onChange?:(listener:()=>void)=>()=>void};
};
const domain=()=>window as Domain;
const trio=['retatrutide','bpc-157','ghk-cu'];
const spring={type:'spring',stiffness:490,damping:41} as const;
const ease=[.22,.74,.22,1] as const;
const paths={home:['/','/index','/storefront-v2'],bulk:['/bulk-orders'],subscribe:['/subscribe-and-save'],members:['/memberships']};
type Page=keyof typeof paths;
type Location={page:Page;host:HTMLElement;source:HTMLElement};
const sources:Record<Page,string>={
  home:'[data-home-bulk]',bulk:'.nl-bulk-hero',subscribe:'[data-pss-planner]',members:'.mx-membership-page:not(.mx-membership-embedded)'
};
function currentPage(){
  const path=window.location.pathname.replace(/\.html$/,'').replace(/\/$/,'')||'/';
  return (Object.keys(paths) as Page[]).find(key=>paths[key].includes(path));
}
function createLocation(page:Page):Location|null{
  const source=document.querySelector<HTMLElement>(sources[page]);
  if(!source)return null;
  const before=page==='members'?source.querySelector('[data-mx-comparison]'):page==='subscribe'?source.querySelector('.pss-catalog .pss-search'):source;
  if(!before?.parentElement)return null;
  let host=before.previousElementSibling as HTMLElement|null;
  if(host?.dataset.pmSlot!==page){
    host=document.createElement('div');
    host.dataset.pmSlot=page;
    before.before(host);
  }
  return {page,source,host};
}
function useLocation(){
  const [location,setLocation]=useState<Location|null>(null);
  useLayoutEffect(()=>{
    const page=currentPage();
    if(!page)return;
    let current:Location|null=null,frame=0;
    const scan=()=>{
      frame=0;
      const next=createLocation(page);
      if(next?.host===current?.host&&next?.source===current?.source)return;
      current=next;setLocation(next);
    };
    scan();
    const observer=new MutationObserver(records=>{
      if(frame)return;
      if(current?.host.isConnected&&current.source.isConnected)return;
      if(!current&&!records.some(record=>(record.target instanceof Element&&record.target.closest(sources[page]))||Array.from(record.addedNodes).some(node=>
        node instanceof Element&&(node.matches(sources[page])||node.querySelector(sources[page])))))return;
      frame=requestAnimationFrame(scan);
    });
    observer.observe(document.body,{childList:true,subtree:true});
    // The original storefront also rebuilds route hosts and translations.
    window.addEventListener('pageshow',scan);
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('pageshow',scan);};
  },[]);
  return location;
}
function Choice({label,options,value,onChange,id}:{label:string;options:{value:string;text:string;detail?:string}[];value:string;onChange:(v:string)=>void;id:string}){
  const reduce=useReducedMotion();
  return <fieldset className={'pm-choice pm-choice-'+id}>
    <legend>{label}</legend><div className="pm-picks">
    {options.map(option=><button key={option.value} type="button" aria-pressed={value===option.value} onClick={()=>onChange(option.value)}>
      {value===option.value&&<motion.i aria-hidden="true" layoutId={reduce?undefined:'indicator-'+id} transition={reduce?{duration:0}:spring}/>}
      <span>{option.text}</span>{option.detail&&<small>{option.detail}</small>}
    </button>)}</div>
  </fieldset>;
}
function RollingPrice({cents,format}:{cents:number;format:(dollars:number)=>string}){
  const reduce=useReducedMotion(),node=useRef<HTMLSpanElement>(null),value=useRef(cents);
  useLayoutEffect(()=>{
    const write=(now:number)=>{value.current=now;if(node.current)node.current.textContent=format(Math.round(now)/100);};
    if(reduce||value.current===cents){write(cents);return;}
    const control=animate(value.current,cents,{duration:.36,ease:[...ease],onUpdate:write,onComplete:()=>write(cents)});
    return ()=>control.stop();
  },[cents,format,reduce]);
  return <><span className="pm-visually-hidden">{format(cents/100)}</span><span aria-hidden="true" ref={node}/></>;
}
function dispatchSelection(input:HTMLSelectElement|HTMLInputElement|undefined|null,value:string){
  if(!input)return;
  if(input instanceof HTMLInputElement){input.checked=true;}else input.value=value;
  input.dispatchEvent(new Event('change',{bubbles:true}));
}
function BulkCalculator({source,home}:{source:HTMLElement;home:boolean}){
  const store=domain().AltaStore!,pricing=domain().PureQuantityPricing!,reduce=useReducedMotion();
  const native=home?source as HTMLFormElement:null;
  const compound=native?.querySelector<HTMLSelectElement>('[data-home-bulk-compound]');
  const strength=native?.querySelector<HTMLSelectElement>('[data-home-bulk-size]');
  const products=trio.map(id=>store.product(id)).filter((p):p is Product=>!!p&&p.variants.length>0);
  const tiers=pricing.TIERS.filter(t=>t.bps>0).slice().sort((a,b)=>a.min-b.min);
  const [id,setId]=useState(compound?.value||products[0].id);
  const product=products.find(p=>p.id===id)||products[0];
  const variants=product.variants.slice().sort((a,b)=>parseFloat(a.size)-parseFloat(b.size)||a.size.localeCompare(b.size));
  const [sizeById,setSizes]=useState<Record<string,string>>(()=>strength?.value?{[id]:strength.value}:{});
  const variant=variants.find(v=>v.size===sizeById[id])||variants[0];
  const [tier,setTier]=useState(Number(native?.querySelector<HTMLInputElement>('[data-home-bulk-tier]:checked')?.value)||tiers[0].min);
  const [message,setMessage]=useState(''),[submitting,setSubmitting]=useState(false);
  const [,refresh]=useState(0);
  const [locale,refreshLocale]=useState(0);
  useEffect(()=>{
    const update=()=>refresh(n=>n+1);
    const language=domain().AltaLocale?.onChange?.(()=>refreshLocale(n=>n+1));
    window.addEventListener('pure:bulk-draft',update);window.addEventListener('storage',update);
    return ()=>{window.removeEventListener('pure:bulk-draft',update);window.removeEventListener('storage',update);language?.();};
  },[]);
  const format=useCallback((n:number)=>store.money(n),[store,locale]);
  const readDraft=():DraftLine[]=>home?[]:store.normalizeLines(store.read('ap-bulk-draft-v2',[]));
  const raw=readDraft(),existing=Array.isArray(raw)?raw.filter(line=>line?.id===id&&Number.isInteger(line.qty)&&line.qty>0).reduce((n,line)=>n+line.qty,0):0;
  const gross=Math.round(variant.price*100)*tier;
  const net=gross-pricing.bulkDiscountCents(gross,Math.min(6000,existing+tier));
  const displayTier=tiers.filter(t=>existing+tier>=t.min).pop();
  const section=useRef<HTMLElement>(null);
  const banner=home?native?.closest<HTMLElement>('.pure-home-volume-section'):source.closest<HTMLElement>('main');
  useLayoutEffect(()=>{
    if(!banner)return;
    banner.dataset.pmBulk=home?'home':'worksheet';
    const visible=home&&section.current&&'IntersectionObserver' in window?new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)document.body.dataset.pmVolumeVisible='true';
      else delete document.body.dataset.pmVolumeVisible;
    },{rootMargin:'-12% 0px -12% 0px'}):null;
    if(section.current)visible?.observe(section.current);
    return ()=>{visible?.disconnect();delete banner.dataset.pmBulk;delete document.body.dataset.pmVolumeVisible;};
  },[banner,home]);
  const chooseProduct=(value:string)=>{
    setId(value);setMessage('');
    dispatchSelection(compound,value);
    const remembered=sizeById[value];
    if(remembered&&strength)dispatchSelection(strength,remembered);
  };
  const chooseSize=(value:string)=>{setSizes(old=>({...old,[id]:value}));setMessage('');dispatchSelection(strength,value);};
  const chooseTier=(value:string)=>{setTier(Number(value));setMessage('');dispatchSelection(native?.querySelector<HTMLInputElement>('[data-home-bulk-tier][value="'+value+'"]'),value);};
  useEffect(()=>{
    if(!native)return;
    const button=native.querySelector<HTMLButtonElement>('[data-home-bulk-checkout]'),notice=native.querySelector('[data-home-bulk-notice]');
    const reflect=()=>{setSubmitting(Boolean(button?.disabled));setMessage(notice?.textContent||'');};
    const observer=new MutationObserver(reflect);observer.observe(native,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']});reflect();
    return ()=>observer.disconnect();
  },[native]);
  const submit=(event:React.FormEvent)=>{
    event.preventDefault();
    if(submitting)return;
    if(native){
      if(compound?.value!==id)dispatchSelection(compound,id);
      if(strength?.value!==variant.size)dispatchSelection(strength,variant.size);
      const radio=native.querySelector<HTMLInputElement>('[data-home-bulk-tier][value="'+tier+'"]');
      if(!radio?.checked)dispatchSelection(radio,String(tier));
      native.requestSubmit();
      return;
    }
    try{
      const add=domain().AltaWorkspace?.addCalculatorSelection;
      if(!add)throw Error('Use the product list below to add a selection.');
      add(id,variant.size,tier);setMessage(tier+' units of '+product.name+' '+variant.size+' added to your bulk order.');
      const mobile=document.querySelector<HTMLButtonElement>('[data-action="bulk-open-summary"]');
      if(mobile?.getClientRects().length)mobile.click();
      else document.querySelector('#ap-bulk-summary')?.scrollIntoView({behavior:reduce?'auto':'smooth',block:'center'});
    }catch(error){setMessage(error instanceof Error?error.message:'Your selection could not be saved.');}
  };
  const Title=home?'h2':'h1';
  return <LayoutGroup id={home?'home-volume':'worksheet-volume'}><section ref={section} className="pm-volume" aria-label="Bulk order calculator">
    <div className="pm-volume-inner"><header className="pm-volume-head"><Title>Bulk orders</Title><a href={home?'/bulk-orders':'#ap-bulk-catalog'}>{home?'View all products':'Full catalog'} <span aria-hidden="true">↗</span></a></header>
    <div className="pm-calculator"><figure className="pm-stage">
      <motion.img key={id+variant.size} initial={reduce?false:{opacity:.55,y:5}} animate={{opacity:1,y:0}} transition={{duration:.22}} src={store.image(product,variant.size)} alt={product.name+' '+variant.size+' product label'} width="1081" height="1455" loading="lazy"/>
      <figcaption><strong>{product.name}</strong><span>{variant.size}</span></figcaption>
    </figure><form className="pm-fields" onSubmit={submit}>
      <Choice label="Compound" id="compound" value={id} onChange={chooseProduct} options={products.map(p=>({value:p.id,text:p.name}))}/>
      <Choice label="Strength" id="strength" value={variant.size} onChange={chooseSize} options={variants.map(v=>({value:v.size,text:v.size}))}/>
      <Choice label="Volume tier" id="tier" value={String(tier)} onChange={chooseTier} options={tiers.map(t=>({value:String(t.min),text:t.min+' units',detail:t.bps/100+'% off'}))}/>
      <div className="pm-estimate"><div><span>Estimated subtotal</span><p>{existing&&displayTier?displayTier.bps/100+'% off with your existing units':tier+' units · '+variant.size}</p></div><div className="pm-prices" aria-live="polite" aria-atomic="true"><del>{format(gross/100)}</del><strong><RollingPrice cents={net} format={format}/></strong></div></div>
      <button className="pm-order" type="submit" disabled={submitting}>{home?'Bulk checkout':'Add to bulk order'} <span aria-hidden="true">→</span></button>
      <p className="pm-message" role="status">{message}</p>
    </form></div></div>
  </section></LayoutGroup>;
}
function useProgramEntrance(source:HTMLElement,selector:string,refreshRoot?:Element|null){
  const reduce=useReducedMotion();
  useEffect(()=>{
    if(reduce||!('IntersectionObserver' in window))return;
    const seen=new WeakSet<Element>();
    const active=new Map<Element,ReturnType<typeof animate>>();
    const appear=new IntersectionObserver(entries=>{
      const visible=entries.filter(entry=>entry.isIntersecting).map(entry=>entry.target);
      visible.forEach((node,index)=>{
        appear.unobserve(node);
        const animation=animate(node,{opacity:[.75,1],y:[12,0]},{duration:.38,delay:Math.min(index,2)*.06,ease:[...ease]});
        active.set(node,animation);animation.then(()=>active.delete(node));
      });
    },{threshold:.08});
    function register(){for(const node of source.querySelectorAll(selector))if(!seen.has(node)){seen.add(node);appear.observe(node);}}
    register();
    const changes=refreshRoot?new MutationObserver(register):null;
    if(refreshRoot)changes?.observe(refreshRoot,{childList:true});
    return ()=>{changes?.disconnect();appear.disconnect();for(const running of active.values())running.stop();};
  },[source,selector,refreshRoot,reduce]);
}
function SubscriptionProgress({source}:{source:HTMLElement}){
  useProgramEntrance(source,'.pss-benefits li');
  const meter=source.querySelector<HTMLProgressElement>('[data-pss-progress]'),reduce=useReducedMotion();
  const read=()=>({count:meter?.value||0,total:meter?.max||4});
  const [progress,setProgress]=useState(read);
  useEffect(()=>{
    if(!meter)return;
    const update=()=>setProgress(read());
    const observer=new MutationObserver(update);observer.observe(meter,{attributes:true,attributeFilter:['max','value']});update();
    return ()=>observer.disconnect();
  },[meter]);
  return <div className="pm-plan-meter" aria-hidden="true"><div><span>Your selections</span><strong>{progress.count} / {progress.total}</strong></div>
    <span className="pm-plan-track"><motion.i animate={{scaleX:progress.count/progress.total}} initial={false} transition={reduce?{duration:0}:spring}/></span>
  </div>;
}
function BillingSwitch({source}:{source:HTMLElement}){
  useProgramEntrance(source,'.mx-card',source.querySelector('[data-mx-comparison]'));
  const find=()=>source.querySelector<HTMLButtonElement>('.mx-billing [aria-pressed="true"]')?.dataset.mxPeriod||'monthly';
  const [value,setValue]=useState(find);
  const annualDetail=source.querySelector('.mx-billing [data-mx-period="annual"] span')?.textContent||undefined;
  useLayoutEffect(()=>{
    const comparison=source.querySelector('[data-mx-comparison]');
    if(!comparison)return;
    const desktop=window.matchMedia('(min-width:760px)');
    const saved=new Map<string,boolean>();
    const organize=()=>{
      for(const group of comparison.querySelectorAll<HTMLElement>('.mx-card > .mx-feature-groups')){
        const card=group.parentElement!,name=card.querySelector('h3')?.textContent||'Membership';
        const details=document.createElement('details'),summary=document.createElement('summary');
        details.className='pm-member-benefits';summary.textContent=name+' benefits';details.append(summary);
        details.open=saved.get(name)??desktop.matches;
        details.addEventListener('toggle',()=>{saved.set(name,details.open);});
        group.before(details);details.append(group);
        const action=card.querySelector(':scope > .mx-choose,:scope > .mx-current-note');
        if(action)details.before(action);
      }
    };
    const observer=new MutationObserver(organize);
    observer.observe(comparison,{childList:true});organize();
    return ()=>observer.disconnect();
  },[source]);
  useLayoutEffect(()=>{
    const sync=()=>setValue(find());
    const node=source.querySelector('[data-mx-comparison]');
    if(!node)return;
    const observer=new MutationObserver(sync);
    observer.observe(node,{childList:true});sync();
    return ()=>observer.disconnect();
  },[source]);
  const choose=(period:string)=>{
    if(value===period)return;
    const trigger=document.activeElement;
    source.querySelector<HTMLButtonElement>('.mx-billing [data-mx-period="'+period+'"]')?.click();
    setValue(find());
    if(trigger instanceof HTMLElement)trigger.focus({preventScroll:true});
  };
  return <LayoutGroup id="member-billing"><div className="pm-member-switch"><Choice label="Membership term" id="billing" value={value} onChange={choose} options={[{value:'monthly',text:'Monthly'},{value:'annual',text:'Annual',detail:annualDetail}]}/></div></LayoutGroup>;
}
export default function ProgramMotion(){
  const location=useLocation();
  useLayoutEffect(()=>{
    if(!location)return;
    const {page}=location;
    document.body.dataset.pmProgram=page;
    return ()=>{delete document.body.dataset.pmProgram;};
  },[location]);
  if(!location)return null;
  const {page,host,source}=location;
  const ready=domain().AltaStore&&domain().PureQuantityPricing?.TIERS?.some(t=>t.bps>0)&&trio.every(id=>domain().AltaStore?.product(id)?.variants.length);
  const content=page==='members'?<BillingSwitch source={source}/>:page==='subscribe'?<SubscriptionProgress source={source}/>:ready?<BulkCalculator key={page} source={source} home={page==='home'}/>:null;
  return content?createPortal(content,host):null;
}
