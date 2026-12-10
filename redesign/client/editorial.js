(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.document) api.install(root.document, root);
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';

  const postalPattern = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/;

  function postalResult(raw, letters, province, french) {
    const code = String(raw || '').toUpperCase().replace(/\s+/g, '');
    if (!postalPattern.test(code)) return {
      ok: false,
      text: french ? 'Entrez les six caractères valides du code postal canadien, par exemple H2X 1Y4.' : 'Enter all six valid characters of a Canadian postal code, for example M5V 3A8.'
    };
    if (!String(letters || '').includes(code[0])) return {
      ok: false,
      text: french ? 'La première lettre correspond à une autre région postale. Vérifiez la province de destination.' : 'The first letter belongs to a different postal region. Check the destination province.'
    };
    return {
      ok: true,
      text: code.slice(0, 3) + ' ' + code.slice(3) + ' · ' + (french
        ? 'Format et région postale compatibles avec ' + province + '. Cela ne confirme pas une adresse, une ville ou un service de livraison.'
        : 'Format and postal region match ' + province + '. This does not verify an address, city or delivery service.')
    };
  }

  function tierResult(values, tiers, maximumPerStrength) {
    const maximum = Number(maximumPerStrength || 100);
    const numbers = values.map(value => String(value).trim() === '' ? NaN : Number(value));
    const total = numbers.reduce((sum, number) => sum + number, 0);
    if (!numbers.length || numbers.some(value => !Number.isSafeInteger(value) || value < 0 || value > maximum) || !Number.isSafeInteger(total) || total > 6000) {
      return { ok: false, text: 'Enter a whole number from 0 to ' + maximum + ' for each strength of the same compound.' };
    }
    if (!Array.isArray(tiers) || !tiers.length || tiers.some(tier => !Number.isSafeInteger(tier.min) || tier.min < 1 || !Number.isSafeInteger(tier.bps) || tier.bps < 0 || tier.bps > 10000)) {
      return { ok: false, text: 'The current quantity tiers are unavailable. Open Bulk Orders to check the applicable price.' };
    }
    const ordered = [...tiers].sort((a, b) => b.min - a.min);
    const current = ordered.find(tier => total >= tier.min);
    const rate = current?.bps || 0;
    const nextDiscount = [...ordered].reverse().find(tier => tier.bps > 0);
    return {
      ok: true,
      total,
      bps: rate,
      text: total + ' ' + (total === 1 ? 'vial' : 'vials') + ' of one compound · ' + (rate
        ? rate / 100 + '% off the applicable bulk list. Confirm the exact unit prices, currency and total in Bulk Orders.'
        : (nextDiscount ? 'Below the ' + nextDiscount.min + '-vial bulk threshold. ' : 'No quantity reduction applies. ') + 'This is a quantity check, not a price quote.')
    };
  }

  const searchText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function filterDirectory(directory) {
    const query = searchText(directory.querySelector('[data-ed-query]')?.value).trim();
    const topic = directory.querySelector('[data-ed-topic]')?.value || '';
    let count = 0;
    for (const item of directory.querySelectorAll('[data-ed-item]')) {
      item.hidden = Boolean(topic && item.dataset.topic !== topic) || !searchText(item.textContent + ' ' + (item.dataset.terms || '')).includes(query);
      if (!item.hidden) count++;
    }
    const empty = directory.querySelector('[data-ed-empty]');
    if (empty) empty.hidden = count > 0;
    const countElement = directory.querySelector('[data-ed-count]');
    if (countElement) {
      const label = directory.querySelector('.ed-questions') ? 'question' : 'guide';
      countElement.textContent = count + ' ' + label + (count === 1 ? '' : 's');
      countElement.setAttribute('role', 'status');
    }
    return count;
  }

  function showResult(form, result) {
    const out = form.querySelector('output');
    if (!out) return;
    out.textContent = result.text;
    out.dataset.editorialState = result.ok ? 'success' : 'error';
    out.setAttribute('role', 'status');
    out.setAttribute('aria-live', 'polite');
    for (const input of form.querySelectorAll('input')) {
      if (result.ok) input.removeAttribute('aria-invalid');
      else input.setAttribute('aria-invalid', 'true');
    }
    if (!result.ok) form.querySelector('input')?.focus();
  }

  function emailDraft(form, document) {
    const messageInput = form.elements.namedItem('message');
    const message = messageInput?.value.trim() || '';
    if (!message) {
      messageInput?.setAttribute('aria-invalid', 'true');
      messageInput?.focus();
      return;
    }
    messageInput.removeAttribute('aria-invalid');
    const reference = form.elements.namedItem('reference')?.value.trim() || '';
    const topic = form.elements.namedItem('topic')?.value || 'Support enquiry';
    const subject = 'PURE — ' + topic;
    const body = (reference ? 'Reference: ' + reference + '\n\n' : '') + message;
    let result = form.querySelector('[data-ed-draft]');
    if (!result) {
      result = document.createElement('section');
      result.dataset.edDraft = '';
      form.append(result);
    }
    result.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = 'Email draft';
    const description = document.createElement('p');
    description.textContent = 'To support@getpurelabs.com. Review the draft in your email app before sending.';
    const preview = document.createElement('p');
    preview.className = 'ed-draft-body';
    preview.textContent = subject + '\n\n' + body;
    const open = document.createElement('a');
    open.className = 'ed-btn';
    open.textContent = 'Open in email app';
    open.href = 'mailto:support@getpurelabs.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    result.append(heading, description, preview, open);
    result.hidden = false;
    result.tabIndex = -1;
    result.focus();
  }

  function install(document, view) {
    if (document.documentElement.hasAttribute('data-pure-editorial-ready')) return;
    document.documentElement.setAttribute('data-pure-editorial-ready', '');
    document.addEventListener('click', event => {
      const button = event.target.closest?.('[data-ed-jump]');
      if (!button) return;
      const target = document.getElementById(button.dataset.edJump);
      if (!target) return;
      event.preventDefault();
      target.tabIndex = -1;
      target.scrollIntoView?.({ block: 'start' });
      target.focus({ preventScroll: true });
      if (view?.history && view.location?.protocol !== 'about:') view.history.replaceState(null, '', '#' + encodeURIComponent(target.id));
    });
    const update = event => {
      const control = event.target;
      if (control.matches?.('[data-ed-query],[data-ed-topic]')) {
        const directory = control.closest('[data-ed-filter]');
        if (directory) filterDirectory(directory);
      }
      const form = control.closest?.('form[data-svc-postal],form[data-svc-tier]');
      if (form) {
        const out = form.querySelector('output');
        if (out) { out.textContent = ''; delete out.dataset.editorialState; }
        for (const input of form.querySelectorAll('input')) input.removeAttribute('aria-invalid');
      }
    };
    document.addEventListener('input', update);
    document.addEventListener('change', update);
    document.addEventListener('submit', event => {
      const form = event.target;
      if (form.matches('form[data-svc-postal]')) {
        event.preventDefault();
        showResult(form, postalResult(form.elements.namedItem('postal')?.value, form.dataset.letters, form.dataset.province, form.dataset.french === 'yes'));
      } else if (form.matches('form[data-svc-tier]')) {
        event.preventDefault();
        let tiers;
        try { tiers = JSON.parse(form.dataset.bulkTiers || 'null'); } catch (_) { tiers = null; }
        const inputs = [...form.querySelectorAll('input[type="number"]')];
        showResult(form, tierResult(inputs.map(input => input.value), tiers, inputs[0]?.max));
      } else if (form.matches('form[data-ed-contact]')) {
        event.preventDefault();
        emailDraft(form, document);
      }
      // Report lookup uses a native GET /coas?q= form action; the URL is
      // useful with or without this enhancement script.
    });
    for (const directory of document.querySelectorAll('[data-ed-filter]')) filterDirectory(directory);
  }

  return { postalResult, tierResult, filterDirectory, install };
});
