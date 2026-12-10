'use strict';
// Real storefront components and pricing with isolated, loopback-only data.
const {test,expect}=require('@playwright/test');
const FIX='/tests/checkout-parity/fixture.html';
async function pageReady(page,view,params=''){
 await page.goto(FIX+'?view='+view+(params?'&'+params:''));
 await page.waitForFunction(()=>window.__fixtureReady===true);
 await page.evaluate(()=>document.fonts.ready);
 if(view==='delivery'||view==='payment'){
  await page.locator('[data-nlx-next]').click();
  if(view==='payment'&&await page.locator('.nlx-step-delivery').isVisible())await page.locator('[data-nlx-next]').click();
  if(view==='payment')await expect(page.locator('[name=payment_choice]').first()).toBeAttached();
 }
 const errors=await page.evaluate(()=>window.__fixtureErrors);
 expect(errors,'Isolated fixture must not have runtime exceptions').toEqual([]);
}
async function capture(page,name){
 await test.info().attach(name,{body:await page.screenshot({animations:'disabled',fullPage:false}),contentType:'image/png'});
}
async function box(locator){return locator.boundingBox()}

test('VIS-01 desktop cart geometry, independent scroll and pinned footer',async({page})=>{
 await pageReady(page,'cart','many=1');
 await capture(page,'cart-open-desktop');
 const panel=await box(page.locator('.ap-cart-dialog'));
 const widthRatio=panel.width/page.viewportSize().width;
 expect(widthRatio).toBeGreaterThanOrEqual(.27);
 expect(widthRatio).toBeLessThanOrEqual(.30);
 const upper=page.getByTestId('cart-product-scroll');
 const footer=page.getByTestId('cart-fixed-footer');
 await expect(upper).toBeVisible();await expect(footer).toBeVisible();
 const before=await box(footer);
 await upper.evaluate(node=>{node.scrollTop=250});
 await page.waitForTimeout(70);
 await capture(page,'cart-scrolled');
 const after=await box(footer);
 expect(Math.abs(after.y-before.y),'Pinned footer moved when product list scrolled').toBeLessThanOrEqual(3);
 expect(await upper.evaluate(node=>node.scrollTop)).toBeGreaterThan(100);
});
test('VIS-02 cart coupon expands without pushing primary controls away',async({page})=>{
 await pageReady(page,'cart','many=1');
 const footer=page.getByTestId('cart-fixed-footer');
 await expect(footer).toBeVisible();
 const before=await box(footer);
 await page.locator('details.nlc-coupon summary').click();
 await capture(page,'cart-coupon-expanded');
 const after=await box(footer);
 expect(Math.abs((after.y+after.height)-(before.y+before.height)),'Footer bottom must remain anchored').toBeLessThanOrEqual(6);
 expect(await footer.evaluate(node=>getComputedStyle(node).overflowY)).not.toBe('auto');
 await expect(page.getByRole('link',{name:/proceed to checkout/i})).toBeInViewport();
 await expect(page.locator('[data-nlc-wallets]')).toBeHidden();
 await expect(page.locator('.nlc-proceed')).toContainText(/USD\)/);
});
test('hosted card eligibility exposes supported wallet artwork and local checkout links',async({page})=>{
 await pageReady(page,'cart','provider=hosted');
 for(const [wallet,asset] of [['apple','apple-mark-clean'],['google','google-g-clean']]){
  const link=page.locator('[data-nlc-wallet="'+wallet+'"]');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href','/checkout?wallet='+wallet);
  await expect(link).toHaveAttribute('aria-disabled','false');
  const image=link.locator('img');
  await expect(image).toHaveAttribute('src','/assets/payment-brands/'+asset+'.svg');
  await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 }
 await capture(page,'eligible-hosted-wallet-marks');
});
test('VIS-03 checkout uses compact benchmark proportions and a single loaded font family',async({page})=>{
 await pageReady(page,'shipping');await capture(page,'shipping-desktop');
 const b=await box(page.locator('.nlx-page'));
 const ratio=b.width/page.viewportSize().width;
 expect(ratio).toBeGreaterThanOrEqual(.86);
 expect(ratio).toBeLessThanOrEqual(.89);
 const font=await page.locator('.nlx-checkout-root').evaluate(x=>getComputedStyle(x).fontFamily);
 expect(font.toLowerCase()).toContain('archivo');
 expect(await page.evaluate(()=>[...document.fonts].some(face=>face.family==='Archivo'&&face.status==='loaded'))).toBe(true);
 await expect(page.locator('select[name=country]')).toBeVisible();
 await expect(page.locator('.nlx-summary')).toBeVisible();
});
test('VIS-04 Continue button has strong white-on-black contrast',async({page})=>{
 await pageReady(page,'shipping');
 const cta=page.locator('[data-nlx-next]');
 await expect(cta).toBeEnabled();
 const s=await cta.evaluate(x=>({color:getComputedStyle(x).color,background:getComputedStyle(x).backgroundColor}));
 expect(s.color).toBe('rgb(255, 255, 255)');
 const rgb=s.background.match(/\d+/g).map(Number);
 expect(rgb).toHaveLength(3);
 const linear=rgb.map(c=>c/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
 expect(1.05/(.05+.2126*linear[0]+.7152*linear[1]+.0722*linear[2])).toBeGreaterThanOrEqual(7);
 await capture(page,'primary-button-contrast');
});
test('VIS-05 protection Read more is inline and never opens another page',async({page})=>{
 await pageReady(page,'delivery');
 let alerts=0,popups=0;
 page.on('dialog',d=>{alerts++;d.dismiss()});
 page.on('popup',p=>{popups++;p.close()});
 const disclosure=page.getByTestId('protection-disclosure');
 await expect(disclosure).toBeVisible();
 const oldURL=page.url();await disclosure.click();
 await expect(disclosure).toHaveAttribute('aria-expanded','true');
 await expect(page.getByTestId('protection-disclosure-panel')).toBeVisible();
 expect(page.url()).toBe(oldURL);
 expect(alerts).toBe(0);expect(popups).toBe(0);
 await capture(page,'protection-inline-expanded');
});
test('VIS-06 Priority disclosure is inline and Cold Chain is unavailable',async({page})=>{
 await pageReady(page,'delivery');
 await expect(page.locator('[data-nlx-extra="priority"]')).not.toBeChecked();
 await expect(page.locator('[data-nlx-extra="cold_chain"]')).toHaveCount(0);
 let dialogs=0;page.on('dialog',d=>{dialogs++;d.dismiss()});
 for(const id of ['priority']){
  const toggle=page.getByTestId(id+'-disclosure');
  await expect(toggle).toBeVisible();await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  await expect(page.getByTestId(id+'-disclosure-panel')).toBeVisible();
 }
 expect(dialogs).toBe(0);await capture(page,'delivery-inline-extras');
});
test('VIS-07 estimates distinguish business-day delivery from promised arrival',async({page})=>{
 await pageReady(page,'delivery');
 const first=page.locator('.nlx-delivery-card').first();
 await expect(first).toContainText(/Estimated arrival/);
 await expect(first.locator('time')).toHaveAttribute('datetime',/^\d{4}-\d{2}-\d{2}$/);
 await expect(page.locator('.nlx-delivery-card').filter({has:page.locator('[value=next_day]')})).toContainText('Next business day after dispatch');
 await capture(page,'shipping-estimates');
});
test('VIS-08 an existing balance links to the balance checkout and unavailable membership offers stay hidden',async({page})=>{
 await pageReady(page,'delivery');
 const points=page.locator('[data-nlx-points]');
 await expect(points).toContainText('120 points');
 await expect(points).toContainText('$2.50 store credit');
 await expect(points.getByRole('link',{name:/use existing balance/i})).toHaveAttribute('href','/checkout?balance=1');
 await expect(page.locator('[data-pure-membership-offer]')).toBeHidden();
 await capture(page,'existing-account-balance');
});
test('VIS-09 unconfigured methods cannot place payments or collect card details',async({page})=>{
 await pageReady(page,'payment','provider=off');
 await expect(page.locator('.nlx-terms input[type=checkbox]')).toHaveCount(2);
 for(const wallet of await page.locator('[data-nlx-wallets] button').all())await expect(wallet).toBeDisabled();
 await expect(page.locator('[data-nlx-place]')).toBeDisabled();
 await expect(page.locator('input[autocomplete^="cc-"]')).toHaveCount(0);
 await capture(page,'payment-no-provider');
});
test('VIS-10 desktop summary remains visible while user scrolls checkout',async({page})=>{
 await pageReady(page,'payment');
 await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight-window.innerHeight));
 await page.waitForTimeout(90);
 await capture(page,'summary-after-scroll');
 const b=await box(page.locator('.nlx-summary'));
 expect(b.y).toBeGreaterThanOrEqual(0);
 expect(b.y).toBeLessThan(120);
});
for(const width of [768,390,375]){
 test('VIS-11 responsive checkout '+width+'px with no horizontal overflow',async({page})=>{
  await page.setViewportSize({width,height:width===768?1024:844});
  await pageReady(page,'payment');await capture(page,'checkout-'+width+'px');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.locator('.nlx-terms')).toBeVisible();
 });
}
test('VIS-12 short-mobile cart keeps product browsing and checkout accessible',async({page})=>{
 await page.setViewportSize({width:390,height:667});
 await pageReady(page,'cart','many=1');
 await capture(page,'cart-mobile-short');
 const body=page.getByTestId('cart-product-scroll'),footer=page.getByTestId('cart-fixed-footer');
 await expect(body).toBeVisible();await expect(footer).toBeVisible();
 const b=await box(footer);
 expect(b.height).toBeLessThanOrEqual(667*.65);
 await expect(page.getByRole('link',{name:/proceed to checkout/i})).toBeVisible();
});

test('VIS-13 a quantity change obtains a new signed-schedule total without adding free units',async({page})=>{
 await pageReady(page,'shipping');
 const totals=page.locator('[data-nlx-totals] .nlx-grand');
 await expect(totals).toContainText('Total (USD)');
 const initial=await totals.innerText();
 const preview=page.waitForResponse(r=>new URL(r.url()).searchParams.get('checkout')==='cart'&&r.request().method()==='POST');
 await page.locator('[data-nlx-qty="-1"]').first().click();
 const response=await preview, quote=await response.json();
 expect(response.ok()).toBe(true);
 expect(quote.currency).toBe('USD');
 expect(quote.pricing.lines[0].qty).toBe(1);
 expect(quote.discount_cents).toBe(0);
 await expect(totals).not.toHaveText(initial);
 await expect(totals.locator('strong')).toHaveText(new Intl.NumberFormat('en-US',{style:'currency',currency:quote.currency}).format(quote.total_cents/100));
 await expect(page.locator('[data-testid="checkout-bogo-free"]')).toHaveCount(0);
 await capture(page,'repriced-quantity');
});
