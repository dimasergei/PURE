/* Local resource navigation only. No requests, analytics, storage or URL mutation. */
(function () {
  'use strict';
  function normalize(value) {
    return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('en').replace(/[µμ]/g, 'u');
  }
  function connect() {
    for (const browser of document.querySelectorAll('[data-pr-browser]')) {
      if (browser.dataset.prBound === 'true') continue;
      const controls = browser.querySelector('[data-pr-controls]');
      const query = controls?.querySelector('[data-pr-query]');
      const status = controls?.querySelector('[data-pr-status]');
      const cards = [...browser.querySelectorAll('[data-pr-entry]')];
      if (!controls || !query || !status || !cards.length) continue;
      const buttons = [...controls.querySelectorAll('[data-pr-category]')];
      const groups = [...browser.querySelectorAll('[data-pr-group]')];
      const empty = browser.querySelector('[data-pr-empty]');
      const curated = browser.querySelector('[data-pr-curated]');
      const content = new Map(cards.map(card => [card, normalize(card.dataset.prSearch || card.textContent)]));
      const initialOpen = new Map(cards.filter(card => card.tagName === 'DETAILS').map(card => [card, card.open]));
      let category = 'all';
      let wasSearching = false;
      function update() {
        const terms = normalize(query.value).trim().split(/\s+/).filter(Boolean);
        const active = category !== 'all' || terms.length > 0;
        let count = 0;
        for (const card of cards) {
          const matches = (category === 'all' || card.dataset.prEntry === category) && terms.every(term => content.get(card).includes(term));
          card.hidden = !matches;
          if (matches) count++;
          if (card.tagName === 'DETAILS') {
            if (terms.length && matches) card.open = true;
            else if (!terms.length && wasSearching) card.open = initialOpen.get(card);
          }
        }
        for (const group of groups) group.hidden = !group.querySelector('[data-pr-entry]:not([hidden])');
        for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.prCategory === category));
        if (curated) curated.hidden = active;
        if (empty) empty.hidden = count !== 0;
        const noun = browser.dataset.prBrowser === 'faq' ? 'question' : 'resource';
        status.textContent = count + ' ' + noun + (count === 1 ? '' : 's') + (active ? ' shown' : ' in the library');
        wasSearching = terms.length > 0;
      }
      controls.addEventListener('submit', event => { event.preventDefault(); update(); });
      controls.addEventListener('reset', () => {
        category = 'all';
        queueMicrotask(() => { update(); query.focus(); });
      });
      query.addEventListener('input', update);
      for (const button of buttons) button.addEventListener('click', () => { category = button.dataset.prCategory; update(); });
      browser.dataset.prBound = 'true';
      controls.hidden = false;
      update();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', connect, {once: true});
  else connect();
}());
