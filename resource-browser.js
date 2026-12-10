(function () {
  'use strict';
  const root = document.querySelector('[data-resource-browser]');
  if (!root) return;
  const controls = root.querySelector('[data-resource-controls]');
  const query = root.querySelector('[data-resource-query]');
  const buttons = Array.from(root.querySelectorAll('[data-resource-category]'));
  const sections = Array.from(root.querySelectorAll('[data-resource-section]'));
  const cards = Array.from(root.querySelectorAll('[data-resource-card]'));
  const status = root.querySelector('[data-resource-status]');
  const empty = root.querySelector('[data-resource-empty]');
  if (!controls || !query || !status || !cards.length) return;
  let category = 'all';
  function update() {
    const terms = query.value.toLocaleLowerCase('en').trim().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const card of cards) {
      const text = card.textContent.toLocaleLowerCase('en');
      const visible = (category === 'all' || card.dataset.resourceCard === category) && terms.every(term => text.includes(term));
      card.hidden = !visible;
      if (visible) count += 1;
    }
    for (const section of sections) section.hidden = !section.querySelector('[data-resource-card]:not([hidden])');
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.resourceCategory === category));
    status.textContent = count + (count === 1 ? ' resource shown' : ' resources shown');
    if (empty) empty.hidden = count !== 0;
  }
  query.addEventListener('input', update);
  buttons.forEach(button => button.addEventListener('click', function () { category = button.dataset.resourceCategory; update(); }));
  controls.hidden = false;
  update();
}());
