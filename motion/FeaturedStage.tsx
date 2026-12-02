type Variant = {size:string;price:number};
type Product = {id:string;name:string;sku_code:string;group:string;blurb:string;variants:Variant[]};
type Line = {id:string;size:string;qty:number};
type Store = {
  product:(id:string)=>Product|undefined;
  image:(p:Product,size:string)=>string;
  priceMarkup:(price:number)=>string;
  cart:Line[];
  addItems:(lines:Line[])=>void;
};
export type HomeWindow = Window & { AltaStore?:Store };

export function connectFeatured(root:HTMLElement, store:Store, signal:AbortSignal) {
  const node = <T extends HTMLElement = HTMLElement>(s:string) => root.querySelector<T>(s)!;
  const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-atlas-select]'));
  const choices = links.map(link=>store.product(link.dataset.atlasSelect!));
  const sizes = node<HTMLSelectElement>('[data-atlas-size]');
  const qty = node<HTMLInputElement>('[data-atlas-quantity]');
  const art = node<HTMLImageElement>('[data-atlas-image]');
  const detail = node<HTMLAnchorElement>('[data-atlas-detail]');
  const add = node<HTMLButtonElement>('[data-atlas-add]');
  const feedback = node('[data-atlas-feedback]');
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const strengths = new Map<string,string>();
  let index = 0;

  function display(to:number, animate=false) {
    const next = (to+choices.length)%choices.length, product = choices[next];
    if (!product) return;
    const strength = strengths.get(product.id);
    const variant = product.variants.find(v=>v.size===strength) ?? product.variants[0];
    if (!variant) return;
    const direction = Math.sign(to-index)||1;
    if (next!==index) qty.value='1';
    index = next;
    links.forEach((link,i)=>link.setAttribute('aria-current', String(i===index)));
    const artUrl=store.image(product,variant.size);
    if (art.getAttribute('src')!==artUrl) art.src=artUrl;
    art.alt=product.name+' '+variant.size+' product label';
    if (sizes.dataset.product!==product.id) {
      sizes.replaceChildren(...product.variants.map(v=>new Option(v.size,v.size)));
      sizes.dataset.product=product.id;
    }
    sizes.value=variant.size;
    node('[data-atlas-name]').textContent=product.name;
    node('[data-atlas-group]').textContent=product.group;
    node('[data-atlas-blurb]').textContent=product.blurb;
    node('[data-atlas-code]').textContent=product.sku_code;
    node('[data-atlas-count]').textContent=String(index+1).padStart(2,'0')+' / '+String(choices.length).padStart(2,'0');
    node('[data-atlas-price]').innerHTML=store.priceMarkup(variant.price);
    detail.href='/product/'+encodeURIComponent(product.id)+'?size='+encodeURIComponent(variant.size);
    feedback.textContent='';
    if (animate&&!preference.matches) {
      for (const el of [art,node('[data-atlas-name]')]) {
        el.getAnimations().forEach(animation=>animation.cancel());
        el.animate([{transform:'translate3d('+direction*18+'px,0,0) scale(.975)'},{transform:'translate3d(0,0,0) scale(1)'}],
          {duration:430,easing:'cubic-bezier(.16,1,.3,1)'});
      }
    }
  }

  links.forEach((link,i)=>{
    link.addEventListener('click',event=>{
      if (event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0||!choices[i]) return;
      event.preventDefault();display(i,true);
    },{signal});
    link.addEventListener('keydown',event=>{
      const step=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;
      if (!step) return;
      event.preventDefault();display(i+step,true);links[index].focus();
    },{signal});
  });
  sizes.addEventListener('change',()=>{
    const p=choices[index];
    if (p) {strengths.set(p.id,sizes.value);display(index,true);}
  },{signal});
  const specimen=node('[data-atlas-specimen]');
  let touch:{id:number;x:number;y:number}|undefined;
  specimen.addEventListener('pointerdown',event=>{
    if (event.isPrimary&&event.button===0) touch={id:event.pointerId,x:event.clientX,y:event.clientY};
  },{signal});
  window.addEventListener('pointerup',event=>{
    if (!touch||touch.id!==event.pointerId) return;
    const x=event.clientX-touch.x,y=event.clientY-touch.y;touch=undefined;
    if (Math.abs(x)>35&&Math.abs(x)>Math.abs(y)*1.45) display(index+(x<0?1:-1),true);
  },{signal});
  window.addEventListener('pointercancel',()=>{touch=undefined;},{signal});

  add.disabled=false;
  add.addEventListener('click',()=>{
    const p=choices[index], count=qty.valueAsNumber;
    if (!p||!qty.reportValidity()||!Number.isInteger(count)||count<1||count>100) return;
    const line={id:p.id,size:sizes.value,qty:count};
    const current=()=>store.cart.find(row=>row.id===line.id&&row.size===line.size)?.qty??0;
    add.disabled=true;
    try {
      const previous=current();
      store.addItems([line]);
      if (current()!==previous+count) throw Error('The cart could not confirm this item.');
      feedback.textContent=count+' × '+p.name+' · '+line.size+' added.';
      const trigger=document.querySelector<HTMLElement>('.ap-header [data-action="cart"]');
      if (trigger) trigger.click(); else window.location.assign('/cart');
    } catch (error) {
      feedback.textContent=error instanceof Error?error.message:'Could not add this selection. Please try again.';
    } finally {add.disabled=false;}
  },{signal});
  display(0);
}
