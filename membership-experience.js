/* Shared PURE membership presentation. Prices and entitlements come from the server-aligned configuration. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const money = cents => new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'}).format(cents / 100);
  const price = cents => typeof window !== 'undefined' && window.AltaLocale?.price ? window.AltaLocale.price(cents,{showCode:false}) : '<span data-usd-cents="'+cents+'">'+esc(money(cents))+'</span>';
  const names = {member:'MEMBER', vip:'PURE WHITE', elite:'PURE BLACK'};
  const displayName = id => names[id] || 'MEMBER';
  const billingMode = config => config?.billing_mode === 'automatic_recurring' && config?.recurring_available === true ? 'automatic_recurring' : 'prepaid';
  const paidTerm = period => period === 'annual' ? 'one year' : 'one month';

  function benefits(config, id) {
    const plan = config?.plans?.[id] || {};
    const rows = [];
    if (plan.discount_bps > 0) rows.push({group:'Savings & rewards',strong:true, text:`${plan.discount_bps / 100}% off eligible merchandise`});
    if (plan.points_per_dollar > 0) rows.push({group:'Savings & rewards',text:`${plan.points_per_dollar} points per eligible $1 spent`});
    if (plan.free_shipping) rows.push({group:'Shipping & fulfillment',text:plan.shipping_label || config.membership_shipping_label || 'Free US shipping on eligible orders'});
    if (plan.early_access) rows.push({group:'Account benefits',text:'Early access to eligible new releases'});
    if (plan.priority_fulfillment) rows.push({group:'Shipping & fulfillment',text:'Priority order fulfillment'});
    if (plan.monthly_credit_cents > 0) rows.push({group:'Savings & rewards',text:`${money(plan.monthly_credit_cents).replace('.00','')} monthly credit after a qualifying ${money(plan.monthly_credit_min_order_cents ?? 15000).replace('.00','')}+ order`, creditTerms:true});
    if (plan.free_bac_water_3ml) rows.push({group:'Shipping & fulfillment',text:'Reconstitution Solution 3mL with each eligible product order'});
    rows.push({group:'Account benefits',text:'Order history and shipment tracking'});
    rows.push({group:'Account benefits',text:'Points and store credit in your account'});
    return rows;
  }

  function renderCards(config, period = 'monthly', options = {}) {
    period = period === 'annual' ? 'annual' : 'monthly';
    const active = options.active || null, pending = options.pending || null;
    const recurring = billingMode(config) === 'automatic_recurring';
    const enabled = config?.memberships_enabled === true;
    return `<div class="mx-grid">${['member','vip','elite'].filter(id => config?.plans?.[id]).map(id => {
      const plan = config.plans[id], free = id === 'member', current = active?.plan === id || (!active && free && options.context === 'account');
      const fee = plan[`${period}_cents`];
      const payable = enabled && Number.isSafeInteger(fee) && fee > 0;
      const tier = id === 'vip' ? 'white' : id === 'elite' ? 'black' : 'member';
      const badge = current ? 'YOUR CURRENT TIER' : pending?.plan === id ? pending.expired || pending.requires_review ? 'NEEDS ATTENTION' : 'AWAITING PAYMENT' : '';
      let action;
      if (free) action = `<a class="mx-choose mx-choose-secondary" href="${options.context === 'account' ? '/shop' : '/account/signup'}">${options.context === 'account' ? 'Explore the catalog' : 'Create a free account'}<span aria-hidden="true">↗</span></a>`;
      else if (active) action = `<p class="mx-current-note">${current ? 'Your benefits are active.' : 'Choose a new tier after your current paid term ends.'}</p>`;
      else if (pending) action = `<p class="mx-current-note">${pending.expired || pending.requires_review ? 'Review your saved membership order before choosing another tier.' : pending.plan === id ? 'Your membership starts after payment is confirmed.' : 'Finish your pending membership purchase before choosing another tier.'}</p>`;
      else if (payable) action = `<a class="mx-choose" href="/checkout?plan=${id}&period=${period}">Choose ${displayName(id)}<span aria-hidden="true">↗</span></a>`;
      else action = '<button class="mx-choose" type="button" disabled>Enrollment unavailable</button>';
      return `<article class="mx-card mx-card-${tier} mx-card-${id}" data-membership-tier="${id}"${current ? ' aria-label="'+displayName(id)+', current tier"' : ''}>
        ${badge ? '<div class="mx-card-top"><span class="mx-tier-label">'+badge+'</span></div>' : ''}
        <div class="mx-tier-identity"><span class="mx-tier-kind">${free ? 'ACCOUNT' : 'PAID ACCESS'}</span><h3>${displayName(id)}</h3>
        <p class="mx-description">${free ? 'Track orders and manage your account.' : id === 'vip' ? 'Shipping, savings and early access.' : 'Priority fulfillment and additional account credit.'}</p></div>
        <div class="mx-rate"><div class="mx-price">${free ? 'Free' : Number.isSafeInteger(fee) ? price(fee) : '—'}${free ? '' : `<span class="mx-price-period">/ ${period === 'annual' ? 'year' : 'month'}</span>`}</div>
        <p class="mx-billing-note">${free ? 'No membership fee.' : recurring ? `Renews ${period === 'annual' ? 'annually' : 'monthly'} until canceled.` : `${period === 'annual' ? '12-month' : 'Monthly'} access · pay each term separately.`}</p></div>
        <details class="mx-benefit-list"><summary>View benefits <span aria-hidden="true">+</span></summary><div class="mx-feature-groups">${['Savings & rewards','Shipping & fulfillment','Account benefits'].map(group=>{
          const rows=benefits(config,id).filter(benefit=>benefit.group===group);
          return rows.length?`<section><h4>${esc(group)}</h4><ul class="mx-features">${rows.map(row => `<li${row.strong ? ' class="mx-feature-emphasis"' : ''}><span class="mx-check" aria-hidden="true">✓</span><span>${esc(row.text)}${row.creditTerms ? '<a class="mx-benefit-footnote" href="/membership-terms.html#pure-black-credit" aria-label="Read the PURE BLACK monthly credit terms"><span aria-hidden="true">†</span></a>' : ''}</span></li>`).join('')}</ul></section>`:'';
        }).join('')}</div></details>
        ${action}
      </article>`;
    }).join('')}</div>`;
  }

  function terms(config) {
    const recurring = billingMode(config) === 'automatic_recurring';
    return `${recurring ? 'Recurring billing terms are shown before payment.' : 'Memberships are purchased by the month or year.'} Benefits begin after payment is confirmed. Merchandise discounts, reward eligibility and credit terms are shown at checkout. Membership fees do not earn points.`;
  }

  function toggle(period) {
    return `<div class="mx-billing" role="group" aria-label="Membership billing period"><button type="button" data-mx-period="monthly" aria-pressed="${period === 'monthly'}">Monthly</button><button type="button" data-mx-period="annual" aria-pressed="${period === 'annual'}">Annual <span>Save 20%</span></button></div>`;
  }

  function faq(config) {
    const recurring = billingMode(config) === 'automatic_recurring';
    const answers = [
      ['Does billing monthly or annually change my benefits?', 'The benefits are the same for both billing periods. The annual option changes the price and length of access.'],
      ['When do my benefits start?', 'Your benefits begin when your membership payment is confirmed. Sign in to the same account at checkout so your tier, eligible discount and rewards can be applied.'],
      ['How does monthly or annual billing work?', recurring ? 'Choose monthly or annual recurring billing. The exact price, renewal schedule and cancellation terms are shown before payment and in your account.' : 'Choose monthly or annual access, and pay a new invoice when the term ends. Annual access costs approximately 20% less than twelve monthly payments.'],
      ['How does the PURE BLACK monthly credit work?', 'After a qualifying paid product order with at least $150 of eligible merchandise after discounts, $50 is added to your account for a future order. It is issued once per UTC calendar month. Points and store credit do not reduce that qualifying merchandise amount.'],
      ['Can I buy a membership with my product order?', 'Membership checkout is a separate purchase. Your product cart is saved, and you can return to it after membership payment is confirmed. Eligible member benefits then apply to your order.'],
      ['What happens when my paid term ends?', 'Your account, order history and existing reward balances remain available. Paid tier benefits end with the membership term. You can choose another membership from your account.']
    ];
    return `<section class="mx-faq" aria-labelledby="mx-faq-heading"><div><span class="mx-kicker">THE DETAILS</span><h2 id="mx-faq-heading">Membership FAQ</h2><a href="/membership-terms.html">Read membership terms <span aria-hidden="true">↗</span></a></div><div class="mx-faq-list">${answers.map(([question,answer]) => `<details><summary>${esc(question)}<span aria-hidden="true">+</span></summary><p>${esc(answer)}</p></details>`).join('')}</div></section>`;
  }

  function comparisonMarkup(config, period, options) {
    return `<div class="mx-comparison"><header class="mx-compare-head"><h2>Choose your access</h2>${toggle(period)}</header>${renderCards(config,period,options)}<p class="mx-terms"><a href="/membership-terms.html">See full terms.</a></p></div>`;
  }

  function mount(root, config, options = {}) {
    if (!root || !config?.plans) return;
    let period = options.period === 'annual' ? 'annual' : 'monthly';
    if (!root.querySelector('.mx-comparison')) root.innerHTML = comparisonMarkup(config,period,options);
    if (root.dataset.mxBound) return;
    root.dataset.mxBound = 'true';
    root.addEventListener('click', event => {
      const button = event.target.closest('[data-mx-period]');
      if (!button || period === button.dataset.mxPeriod) return;
      period = button.dataset.mxPeriod;
      for (const option of root.querySelectorAll('[data-mx-period]')) option.setAttribute('aria-pressed', String(option === button));
      const fragment = document.createElement('template');
      fragment.innerHTML = renderCards(config,period,options);
      for (const card of root.querySelectorAll('[data-membership-tier]')) {
        const replacement = fragment.content.querySelector('[data-membership-tier="'+card.dataset.membershipTier+'"]');
        const rate = card.querySelector('.mx-rate');
        if (!rate || !replacement) continue;
        rate.innerHTML = replacement.querySelector('.mx-rate').innerHTML;
        const action = card.querySelector('a.mx-choose');
        if (action) action.href = replacement.querySelector('a.mx-choose').href;
        if (card.dataset.membershipTier !== 'member' && typeof rate.animate === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
          rate.animate([{transform:'translateY(5px)'},{transform:'translateY(0)'}],{duration:220,easing:'cubic-bezier(.16,1,.3,1)'});
        }
      }
      button.focus({preventScroll:true});
    });
  }

  function pageMarkup(config, embedded = false) {
    const title = embedded ? 'h2' : 'h1';
    return `<section class="mx-membership-page mx-access${embedded ? ' mx-membership-embedded' : ''}" aria-labelledby="mx-title"><header class="mx-access-lead">
      <div><span class="mx-kicker">PURE / MEMBERSHIPS</span><${title} id="mx-title">MEMBER <br>ACCESS.</${title}><p>Choose a level of access for your research orders. Compare eligible savings, shipping and account benefits below.</p></div>
      <div class="mx-passes" aria-label="Paid membership levels"><div class="mx-pass mx-pass-white"><strong>PURE</strong><span>WHITE / MEMBERSHIP</span></div><div class="mx-pass mx-pass-black"><strong>PURE</strong><span>BLACK / MEMBERSHIP</span></div></div>
    </header><div data-mx-comparison>${comparisonMarkup(config,'monthly',{})}</div>${embedded ? '' : faq(config)}</section>`;
  }

  function page(root, config, embedded) {
    if (!root.querySelector('.mx-access')) root.innerHTML = pageMarkup(config,embedded);
    mount(root.querySelector('[data-mx-comparison]'),config);
  }

  const experience = {displayName, benefits, billingMode, renderCards, mount, page, pageMarkup, terms, paidTerm};
  if (typeof module === 'object' && module.exports) module.exports = experience;
  if (typeof window === 'undefined') return;
  window.PureMemberships = experience;
  function boot() {
    const path = location.pathname.replace(/\/+$/,'').replace(/\.html$/,'') || '/';
    const fullPage = path === '/memberships', homePage = path === '/' || path === '/index';
    const config = window.AltaConversionConfig, main = document.getElementById('ap-main');
    if ((!fullPage && !homePage) || !config?.plans || !main) return;
    const render = () => {
      const root = fullPage ? main : main.querySelector('[data-mx-membership-home]');
      if (root && !root.querySelector('[data-mx-bound]')) page(root,config,!fullPage);
    };
    render();
    if (fullPage) document.title = 'PURE Memberships | PURE';
    if (homePage) new MutationObserver(render).observe(main,{childList:true,subtree:true});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
