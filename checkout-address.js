(() => {
  'use strict';

  function attach(form) {
    const fields = form.elements;
    const street = fields.line1;
    const country = fields.country;
    if (!street || !country || !window.crypto?.randomUUID || street.hasAttribute('aria-controls')) return;

    const label = street.closest('label');
    const wrapper = document.createElement('div');
    wrapper.className = 'pure-address-field';
    label.before(wrapper);
    wrapper.append(label);

    const panel = document.createElement('div');
    panel.className = 'pure-address-results';
    panel.hidden = true;
    const list = document.createElement('ul');
    list.id = 'address-' + crypto.randomUUID();
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Suggested shipping addresses');
    const credit = document.createElement('div');
    credit.className = 'pure-address-credit';
    const logo = document.createElement('img');
    logo.src = '/assets/google-maps-attribution.svg';
    logo.alt = 'Google Maps';
    credit.append(logo);
    panel.append(list, credit);
    wrapper.append(panel);

    street.setAttribute('role', 'combobox');
    street.setAttribute('aria-autocomplete', 'list');
    street.setAttribute('aria-expanded', 'false');
    street.setAttribute('aria-controls', list.id);
    let timer, request, token, options = [], selected = -1;
    function close() {
      clearTimeout(timer);
      request?.abort();
      request = null;
      options = [];
      selected = -1;
      list.replaceChildren();
      panel.hidden = true;
      street.setAttribute('aria-expanded', 'false');
      street.removeAttribute('aria-activedescendant');
    }
    function reset() {
      close();
      token = null;
    }
    function highlight(index) {
      selected = index;
      const row = list.children[index];
      for (const option of list.children) option.setAttribute('aria-selected', String(option === row));
      street.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView?.({block:'nearest'});
    }
    async function lookup(action, params, sessionToken) {
      const controller = new AbortController();
      const input = street.value;
      const region = country.value;
      request = controller;
      const response = await fetch('/api/customer-config?places=' + action, {
        method: 'POST', cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify({...params, country:region, sessionToken})
      });
      if (!response.ok) return null;
      const data = await response.json();
      return !controller.signal.aborted && street.isConnected && street.value === input &&
        country.value === region && document.activeElement === street ? data : null;
    }
    async function choose(index) {
      const choice = options[index];
      if (!choice) return;
      const sessionToken = token;
      reset();
      try {
        const data = await lookup('details', {placeId:choice.placeId}, sessionToken);
        const address = data?.address;
        if (!address?.line1 || address.country !== country.value) return;
        street.value = address.line1;
        if (address.line2) fields.line2.value = address.line2;
        fields.city.value = address.city || '';
        fields.region.value = address.region || '';
        fields.postal_code.value = address.postalCode || '';
        street.dispatchEvent(new Event('change', {bubbles:true}));
        fields.line2.focus();
      } catch { /* Keep the customer's typed address available for manual entry. */ }
    }
    async function suggest(input) {
      if (!street.isConnected || document.activeElement !== street) return;
      try {
        token ||= crypto.randomUUID();
        const data = await lookup('autocomplete', {input}, token);
        if (!Array.isArray(data?.suggestions)) return;
        options = data.suggestions.filter(item => item && typeof item.placeId === 'string' && typeof item.text === 'string').slice(0, 5);
        for (const [index, item] of options.entries()) {
          const row = document.createElement('li');
          row.setAttribute('role', 'option');
          row.setAttribute('aria-selected', 'false');
          row.id = list.id + '-' + index;
          row.textContent = item.text;
          row.addEventListener('mousedown', event => event.preventDefault());
          row.addEventListener('click', () => choose(index));
          list.append(row);
        }
        panel.hidden = !options.length;
        street.setAttribute('aria-expanded', String(!panel.hidden));
      } catch { /* Typing and the existing checkout validation continue when Places is unavailable. */ }
    }
    street.addEventListener('input', event => {
      close();
      const input = street.value.trim();
      if (!input) token = null;
      if (!event.isComposing && input.length >= 3 && ['US','CA'].includes(country.value)) {
        timer = setTimeout(() => suggest(input), 350);
      }
    });
    street.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') { reset(); return; }
      if (!options.length) return;
      if (['ArrowDown','ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        highlight(selected === -1 && delta === -1 ? options.length - 1 : (selected + delta + options.length) % options.length);
      } else if (event.key === 'Enter' && selected >= 0) {
        event.preventDefault();
        choose(selected);
      }
    });
    street.addEventListener('blur', reset);
    country.addEventListener('change', reset);
  }
  window.PureCheckoutAddress = {attach};
})();
