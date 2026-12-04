(() => {
  'use strict';

  const partner = document.getElementById('partner');
  const form = document.getElementById('obc-inquiry');
  if (!partner || !form) return;

  const stage = partner.querySelector('.obc-referral-stage');
  const card = stage?.querySelector('.obc-referral-card');
  if (card && window.matchMedia) {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;

    function drawCard() {
      frame = 0;
      if (motion.matches) {
        card.style.removeProperty('transform');
        return;
      }
      const rect = stage.getBoundingClientRect();
      const height = window.innerHeight;
      const progress = Math.max(0, Math.min(1, (.94 * height - rect.top) / (.64 * height)));
      if (progress === 1) {
        card.style.removeProperty('transform');
        return;
      }
      const ease = progress * progress * (3 - 2 * progress);
      const remaining = 1 - ease;
      const landY = rect.top + rect.height / 2;
      // Begin above the viewport, not just beyond the top edge of the glass panel.
      const startY = -card.offsetHeight * 1.12 - progress * height * .64;
      const x = rect.width * .12 * remaining * Math.sin(progress * Math.PI * 1.15 + .6);
      const y = (startY - landY) * remaining;
      const rx = -351 * remaining + 10.89 * ease;
      const ry = -252 * remaining + 10.31 * ease;
      const rz = 50.42 * remaining - 9.17 * ease;
      card.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) perspective(1050px) rotateX(' + rx + 'deg) rotateY(' + ry + 'deg) rotateZ(' + rz + 'deg)';
    }
    function requestFrame() {
      if (!frame && !motion.matches) frame = requestAnimationFrame(drawCard);
    }
    drawCard();
    if ('ResizeObserver' in window) new ResizeObserver(requestFrame).observe(stage);
    window.addEventListener('scroll', requestFrame, {passive:true});
    window.addEventListener('resize', requestFrame, {passive:true});
    window.addEventListener('pageshow', drawCard);
    motion.addEventListener?.('change', drawCard);
  }

  const usd = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2
  });
  const sliders = Array.from(partner.querySelectorAll('[data-obc-rate]'));
  const estimate = partner.querySelector('[data-obc-estimate]');
  function updateEstimate() {
    let commissionCents = 0;
    for (const slider of sliders) {
      const sales = Number(slider.value);
      commissionCents += Math.round(sales * Number(slider.dataset.obcRate) / 100);
      const value = usd.format(sales);
      partner.querySelector('[data-obc-value="' + slider.name + '"]').value = value;
      slider.setAttribute('aria-valuetext', value + ' USD');
      slider.style.setProperty('--obc-fill', String(100 * sales / Number(slider.max)) + '%');
    }
    estimate.value = usd.format(commissionCents / 100);
  }
  for (const slider of sliders) slider.addEventListener('input', updateEstimate);
  updateEstimate();

  const fields = form.elements;
  const submit = form.querySelector('button[type=submit]');
  const status = form.querySelector('[role=status]');
  let request = null;
  let busy = false;

  function messageFor(field) {
    if (field.name === 'name' && !field.value.trim()) return 'Enter your name.';
    if (field.name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value.trim())) return 'Enter a valid email address.';
    if (field.name === 'message' && field.value.trim().length < 10) return 'Enter at least 10 characters.';
    if (field.name === 'consent' && !field.checked) return 'Consent is required to send an inquiry.';
    return '';
  }

  function validate(field) {
    const error = messageFor(field);
    const id = 'obc-error-' + field.name;
    let hint = form.querySelector('#' + id);
    field.setCustomValidity(error);
    field.setAttribute('aria-invalid', String(!field.validity.valid));
    if (field.validity.valid) {
      field.removeAttribute('aria-describedby');
      hint?.remove();
    } else {
      if (!hint) {
        hint = document.createElement('span');
        hint.className = 'obc-field-error';
        hint.id = id;
        field.closest('label').append(hint);
      }
      hint.textContent = error || field.validationMessage;
      field.setAttribute('aria-describedby', id);
    }
    return field.validity.valid;
  }

  for (const field of [fields.name, fields.email, fields.message, fields.consent]) {
    field.addEventListener('blur', () => validate(field));
    field.addEventListener('input', () => {
      if (field.hasAttribute('aria-invalid')) validate(field);
    });
    field.addEventListener('invalid', () => validate(field));
  }

  function presetInquiry(event) {
    if (busy || !event.detail || typeof event.detail.subject !== 'string') return;
    const subject = event.detail.subject.trim();
    if (!subject) return;
    const existing = Array.from(fields.topic.options).find(option => option.value.toLowerCase() === subject.toLowerCase());
    const previous = fields.topic.querySelector('[data-inquiry-preset]');
    if (existing) fields.topic.value = existing.value;
    else {
      previous?.remove();
      const option = new Option(subject.slice(0, 80), subject.slice(0, 80));
      option.dataset.inquiryPreset = '';
      fields.topic.add(option);
      fields.topic.value = option.value;
    }
    if (typeof event.detail.message === 'string') {
      fields.message.value = event.detail.message.slice(0, fields.message.maxLength);
      if (fields.message.hasAttribute('aria-invalid')) validate(fields.message);
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    document.getElementById('contact').scrollIntoView({ behavior: motion, block: 'start' });
    fields.name.focus({ preventScroll: true });
  }
  // Accept dispatches directly on window or on document (with or without bubbling).
  document.addEventListener('pure:inquiry', presetInquiry);
  window.addEventListener('pure:inquiry', event => {
    if (event.target === window) presetInquiry(event);
  });

  function announce(text, state) {
    status.textContent = text;
    status.dataset.state = state;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    for (const field of [fields.name, fields.email, fields.message, fields.consent]) validate(field);
    if (!form.reportValidity()) return;
    if (!window.crypto?.randomUUID) {
      announce('This browser could not create a secure inquiry. Email support@getpurelabs.com.', 'error');
      return;
    }
    const payload = {
      type: 'contact', name: fields.name.value.trim(), email: fields.email.value.trim(),
      topic: fields.topic.value, message: fields.message.value.trim(),
      consent: fields.consent.checked, website: fields.website.value
    };
    const fingerprint = JSON.stringify(payload);
    if (!request || request.fingerprint !== fingerprint) {
      request = { id: window.crypto.randomUUID(), fingerprint };
    }
    const reference = 'REQ-' + request.id.toUpperCase();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 25000);
    busy = true;
    submit.disabled = true;
    form.setAttribute('aria-busy', 'true');
    announce('Sending your inquiry…', 'pending');
    try {
      const response = await fetch('/api/customer-config', {
        method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, request_id: request.id })
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 429) throw new Error('Please wait a moment and retry. Your details are still here.');
        if (response.status === 409) throw new Error('An earlier request may already be saved. Quote ' + reference + ' when contacting support.');
        if (response.status === 403) throw new Error('This address cannot send the inquiry. Please email support@getpurelabs.com.');
        throw new Error(typeof data.error === 'string' ? data.error : 'Please retry or email support@getpurelabs.com.');
      }
      if (data.received !== true || data.saved !== true || data.reference !== reference) {
        throw new Error('We could not confirm receipt. Retry with the same details or email support@getpurelabs.com.');
      }
      const current = fields.name.value.trim() === payload.name && fields.email.value.trim() === payload.email &&
        fields.topic.value === payload.topic && fields.message.value.trim() === payload.message;
      if (current) {
        form.reset();
        form.querySelector('[data-inquiry-preset]')?.remove();
        for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
      }
      request = null;
      announce('Inquiry received. Your reference is ' + data.reference + '.', 'success');
    } catch (error) {
      const message = error.name === 'AbortError' || error instanceof TypeError || error instanceof SyntaxError
        ? 'Receipt could not be confirmed. Retry with the same details or email support@getpurelabs.com and quote ' + reference + '.'
        : error.message;
      announce(message, 'error');
    } finally {
      window.clearTimeout(timer);
      busy = false;
      form.removeAttribute('aria-busy');
      submit.disabled = false;
    }
  });
  submit.disabled = false;
})();
