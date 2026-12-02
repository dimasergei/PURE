'use client';

import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {useReducedMotion} from 'framer-motion';
import {motionCssEase, motionDistance, motionTiming} from './motion-language';
import './featured-stage.css';

type Variant = {size:string; price:number};
type Product = {id:string; name:string; variants:Variant[]};
type CartItem = {id:string; size:string; qty:number};
type CatalogStore = {
  product:(id:string)=>Product|undefined;
  image:(product:Product,size:string)=>string;
  money:(amount:number)=>string;
  cart:CartItem[];
  addItems:(items:CartItem[])=>void;
};
type StoreWindow = Window & {
  AltaStore?:CatalogStore;
  AltaLocale?:{onChange:(callback:()=>void)=>()=>void};
};
export type FeaturedSelection = {id:string; src:string; name:string; size:string; direction:number};
type Props = {active?:boolean; initialId?:string; initialSize?:string; onProductChange?:(selection:FeaturedSelection)=>void};

const featuredIds = ['bpc-157','retatrutide','ghk-cu','nad'];
const directionLabel = (step:number) => step < 0 ? 'Previous' : 'Next';
const wrap = (value:number,total:number) => ((value % total) + total) % total;
const domain = () => window as StoreWindow;

function useCatalog() {
  const [store,setStore] = useState<CatalogStore>();
  const [,refreshCurrency] = useState(0);
  useEffect(()=>{
    let stopLocale: (()=>void)|undefined;
    const sync = () => {
      const app = domain();
      if (app.AltaStore) setStore(app.AltaStore);
      if (!stopLocale && app.AltaLocale) stopLocale = app.AltaLocale.onChange(()=>refreshCurrency(n=>n+1));
      if (app.AltaStore && app.AltaLocale) observer.disconnect();
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body,{subtree:true,childList:true});
    sync();
    window.addEventListener('pageshow',sync);
    return ()=>{window.removeEventListener('pageshow',sync); observer.disconnect(); stopLocale?.();};
  },[]);
  return store;
}

function getStrength(product:Product, remembered?:string) {
  return product.variants.find(variant=>variant.size===remembered) ?? product.variants[0];
}

export default function FeaturedStage({active=true, initialId='bpc-157', initialSize, onProductChange}:Props) {
  const store = useCatalog(), reduce = useReducedMotion();
  const products = [...new Set([initialId,...featuredIds])].flatMap(id=>{
    const product = store?.product(id);
    return product?.variants?.length ? [product] : [];
  });
  const [cursor,setCursor] = useState({index:0,direction:0});
  const [strengths,setStrengths] = useState<Record<string,string>>(()=>initialSize?{[initialId]:initialSize}:{});
  const [quantity,setQuantity] = useState(1);
  const [feedback,setFeedback] = useState<{kind:'idle'|'pending'|'success'|'error'; message:string}>({kind:'idle',message:''});
  const root = useRef<HTMLElement>(null), title = useRef<HTMLSpanElement>(null), price = useRef<HTMLSpanElement>(null);
  const imageHost = useRef(onProductChange), busy = useRef(false);
  const restoreGrid = useRef<(() => void) | null>(null);
  useEffect(()=>()=>{restoreGrid.current?.();},[]);
  const index = products.length ? wrap(cursor.index,products.length) : 0;
  const product = products[index], variant = product && getStrength(product,strengths[product.id]);
  const src = product && variant && store?.image(product,variant.size);
  useLayoutEffect(()=>{imageHost.current=onProductChange;},[onProductChange]);
  useLayoutEffect(()=>{
    if (!product || !variant || !src) return;
    imageHost.current?.({id:product.id,name:product.name,size:variant.size,src,direction:cursor.direction});
  },[product?.id,product?.name,variant?.size,src,cursor.direction]); // The original store owns product identity.
  useLayoutEffect(()=>{
    if (reduce || !active || !cursor.direction || !title.current || !price.current) return;
    const from = cursor.direction * motionDistance.item;
    const animations = [title.current,price.current].map((node,i)=>node.animate(
      [{transform:'translate3d('+from+'px,0,0)'},{transform:'translate3d(0,0,0)'}],
      {duration:motionTiming.control*1000, delay:i*motionTiming.stagger*1000, easing:motionCssEase}
    ));
    return ()=>animations.forEach(animation=>animation.cancel());
  },[product?.id,variant?.size,reduce,active,cursor.direction]);
  const browse = useCallback((step:number)=>{
    if (products.length < 2) return;
    setCursor(old=>({index:wrap(old.index+step,products.length),direction:Math.sign(step)}));
    setQuantity(1);
    setFeedback({kind:'idle',message:''});
  },[products.length]);
  useEffect(()=>{
    if (!active || !root.current) return;
    const stage = root.current.closest('[data-cinematic-story]');
    const art = stage?.querySelector<HTMLElement>('[data-story-product-swipe]');
    if (!art) return;
    let start:{id:number;x:number;y:number}|null = null;
    const down = (e:PointerEvent) => {
      if (!e.isPrimary || e.button!==0 || (e.target instanceof Element && e.target.closest('a,button,input,select'))) return;
      start = {id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    const up = (e:PointerEvent) => {
      if (!start || e.pointerId!==start.id) return;
      const dx=e.clientX-start.x,dy=e.clientY-start.y;
      start=null;
      if (Math.abs(dx)>=34 && Math.abs(dx)>Math.abs(dy)*1.4) browse(dx<0?1:-1);
    };
    const reset = () => {start=null;};
    art.addEventListener('pointerdown',down);
    window.addEventListener('pointerup',up);
    window.addEventListener('pointercancel',reset);
    window.addEventListener('blur',reset);
    return ()=>{art.removeEventListener('pointerdown',down);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',reset);window.removeEventListener('blur',reset);};
  },[active,browse,Boolean(product)]);

  if (!product || !variant || !store) return null;

  function add() {
    if (busy.current || !store || !product || !variant) return;
    busy.current = true;
    setFeedback({kind:'pending',message:'Adding to cart…'});
    const line = {id:product.id,size:variant.size,qty:quantity};
    const count = () => store.cart.find(row=>row.id===line.id && row.size===line.size)?.qty ?? 0;
    try {
      const previous=count();
      store.addItems([line]);
      if (count()!==previous+line.qty) throw Error('The cart could not confirm this item.');
      setFeedback({kind:'success',message:line.qty+' × '+product.name+' · '+line.size+' added.'});
      const cart = document.querySelector<HTMLElement>('.ap-header [data-action="cart"]');
      if (cart) cart.click();
      else window.location.assign('/cart');
    } catch (error) {
      setFeedback({kind:'error',message:error instanceof Error?error.message:'The cart could not add this item. Try again.'});
    } finally {
      busy.current = false;
    }
  }

  function browseGrid(event:React.MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0) return;
    const section = document.querySelector<HTMLElement>('#ap-main .nl-featured:not(.ap-related)');
    if (!section) return;
    const rail = section.querySelector<HTMLElement>('.nl-carousel');
    if (rail && !section.hasAttribute('data-featured-grid')) {
      const grid = document.createElement('div');
      grid.className = 'fs-grid-cards';
      grid.setAttribute('role','group');
      grid.setAttribute('aria-label',section.querySelector('h2')?.textContent || 'Featured compounds');
      // Move the merchant's existing card nodes so variant choices and native cart actions persist.
      grid.append(...Array.from(rail.childNodes));
      rail.replaceWith(grid);
      section.dataset.featuredGrid = '';
      restoreGrid.current = () => {
        if (!grid.isConnected) return;
        rail.append(...Array.from(grid.childNodes));
        grid.replaceWith(rail);
        section.removeAttribute('data-featured-grid');
      };
      document.dispatchEvent(new Event('pure:motion-layout'));
    }
    if (!section.hasAttribute('data-featured-grid')) return;
    event.preventDefault();
    const head=section.querySelector<HTMLElement>('h2') ?? section;
    head.tabIndex=-1;
    head.focus({preventScroll:true});
    section.scrollIntoView({behavior:'instant',block:'start'});
  }

  const neighbor = (step:number) => {
    if (products.length<2) return null;
    const item = products[wrap(index+step,products.length)];
    const nextSize = getStrength(item,strengths[item.id]).size;
    return <button type="button" data-featured-browse={step} className="fs-browse"
      aria-label={directionLabel(step)+' product, '+item.name} onClick={()=>browse(step)}>
      <img src={store.image(item,nextSize)} alt="" width="32" height="44" loading="lazy" decoding="async"/>
      <span aria-hidden="true">{step<0?'‹':'›'}</span>
    </button>;
  };

  return <section ref={root} className="fs-control" data-featured-stage="" data-product-id={product.id}
    data-size={variant.size} aria-label="Featured product selection" aria-roledescription="carousel" inert={!active}
    onKeyDown={e=>{
      if (!active || (e.target instanceof Element && e.target.closest('select,input')) || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key==='ArrowLeft' || e.key==='ArrowRight') {e.preventDefault();browse(e.key==='ArrowLeft'?-1:1);}
    }}>
    <div className="fs-lineup">
      {neighbor(-1)}
      <div className="fs-identity">
        <a href={'/product/'+encodeURIComponent(product.id)+'?size='+encodeURIComponent(variant.size)} data-featured-detail=""
          aria-label={'View '+product.name+' '+variant.size+' details'}>
          <span ref={title} data-featured-name="">{product.name}</span><i aria-hidden="true">↗</i>
        </a>
        <span ref={price} data-featured-price="">{store.money(variant.price)}</span>
      </div>
      {neighbor(1)}
    </div>
    <div className="fs-buy">
      <label className="fs-size"><span>Strength</span><select value={variant.size} data-featured-size=""
        onChange={e=>{const size=e.currentTarget.value;setStrengths(old=>({...old,[product.id]:size}));setFeedback({kind:'idle',message:''});}}>
        {product.variants.map(v=><option key={v.size} value={v.size}>{v.size}</option>)}
      </select></label>
      <div className="fs-count" role="group" aria-label="Quantity">
        <button type="button" aria-label="Decrease quantity" data-featured-step="-1" disabled={quantity<=1}
          onClick={()=>{setQuantity(n=>Math.max(1,n-1));setFeedback({kind:'idle',message:''});}}>−</button>
        <output data-featured-qty="" aria-label="Quantity">{quantity}</output>
        <button type="button" aria-label="Increase quantity" data-featured-step="1" disabled={quantity>=100}
          onClick={()=>{setQuantity(n=>Math.min(100,n+1));setFeedback({kind:'idle',message:''});}}>+</button>
      </div>
      <button type="button" className="fs-add" data-featured-add="" disabled={feedback.kind==='pending'} onClick={add}>
        {feedback.kind==='pending'?'Adding…':'Add to cart'} <span aria-hidden="true">↗</span>
      </button>
    </div>
    <a href="/shop" className="fs-grid-link" data-featured-grid-link="" onClick={browseGrid}>Browse product grid <span aria-hidden="true">↓</span></a>
    <span className="fs-sr" aria-live={active?'polite':'off'} aria-atomic="true">{product.name}, {variant.size}, {store.money(variant.price)}. {index+1} of {products.length}.</span>
    <p className={'fs-feedback'+(feedback.kind==='error'?' fs-error':'')} role="status" aria-live="polite">{feedback.message}</p>
  </section>;
}
