(() => {
  'use strict';
  const endpoint = '/api/customer-config';
  const summaries = new Map();
  const loading = new Set();
  const panel = document.querySelector('[data-product-reviews]');
  const pageSize = 10;
  let currentPage = 0;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  async function get(params) {
    const response = await fetch(endpoint + '?' + new URLSearchParams(params), {credentials: 'omit'});
    if (!response.ok) throw Error('Reviews temporarily unavailable.');
    return response.json();
  }

  function validSummary(value) {
    return value && Number.isSafeInteger(value.count) && value.count >= 0 &&
      (value.count ? Number.isFinite(value.rating) && value.rating >= 1 && value.rating <= 5 : value.rating === null);
  }

  function drawSummary(node, value) {
    if (!validSummary(value)) {
      node.textContent = 'Reviews unavailable';
      return;
    }
    if (!value.count) {
      node.textContent = 'No reviews yet';
      return;
    }
    const stars = element('span', '★★★★★', 'pure-rating-stars');
    stars.setAttribute('aria-hidden', 'true');
    const fill = element('span', '★★★★★');
    fill.style.width = (value.rating * 20) + '%';
    stars.append(fill);
    const label = value.rating.toFixed(1) + '/5 · ' + value.count + (value.count === 1 ? ' review' : ' reviews');
    node.replaceChildren(stars, element('span', label));
  }

  function updateLinks() {
    for (const link of document.querySelectorAll('[data-product-rating]')) {
      if (summaries.has(link.dataset.productRating)) drawSummary(link, summaries.get(link.dataset.productRating));
    }
  }

  async function hydrateCards() {
    const ids = new Set();
    for (const link of document.querySelectorAll('[data-product-rating]')) {
      const id = link.dataset.productRating;
      if (summaries.has(id)) drawSummary(link, summaries.get(id));
      else if (!loading.has(id) && panel?.dataset.productReviews !== id) ids.add(id);
    }
    const pending = [...ids];
    for (let i = 0; i < pending.length; i += 60) {
      const batch = pending.slice(i, i + 60);
      batch.forEach(id => loading.add(id));
      try {
        const data = await get({reviews: 'products', ids: batch.join(',')});
        for (const id of batch) summaries.set(id, validSummary(data[id]) ? data[id] : null);
      } catch {
        for (const id of batch) summaries.set(id, null);
      } finally {
        batch.forEach(id => loading.delete(id));
        updateLinks();
      }
    }
  }

  function schema(value) {
    document.getElementById('pure-product-rating-schema')?.remove();
    const url = document.querySelector('link[rel="canonical"]')?.href;
    if (!url || !value.count) return;
    const script = element('script');
    script.type = 'application/ld+json';
    script.id = 'pure-product-rating-schema';
    script.textContent = JSON.stringify({'@context': 'https://schema.org', '@type': 'Product', '@id': url + '#product',
      aggregateRating: {'@type': 'AggregateRating', ratingValue: value.rating, reviewCount: value.count, worstRating: 1, bestRating: 5}});
    document.head.append(script);
  }

  function ratingDistribution(data) {
    const chart = element('dl', undefined, 'pure-rating-distribution');
    chart.setAttribute('aria-label', 'Rating distribution');
    for (let rating = 5; rating >= 1; rating--) {
      const count = data.distribution[rating - 1];
      const row = element('div'), bar = element('meter'), number = element('dd', String(count));
      bar.min = 0;
      bar.max = data.count;
      bar.value = count;
      bar.setAttribute('aria-hidden', 'true');
      number.prepend(bar);
      row.append(element('dt', rating + (rating === 1 ? ' star' : ' stars')), number);
      chart.append(row);
    }
    return chart;
  }

  function actions() {
    const link = element('a', 'Review this product', 'pure-write-review');
    link.href = '/account/purchases?product_review=' + encodeURIComponent(panel.dataset.productReviews);
    return link;
  }

  function pageButton(label, page) {
    const button = element('button', label);
    button.type = 'button';
    button.addEventListener('click', () => loadPage(page, true));
    return button;
  }

  async function loadPage(page, moveFocus = false) {
    panel.setAttribute('aria-busy', 'true');
    panel.querySelectorAll('button').forEach(button => { button.disabled = true; });
    const id = panel.dataset.productReviews;
    try {
      const data = await get({reviews: 'product', id, offset: String(page * pageSize)});
      if (!validSummary(data) || !Array.isArray(data.reviews) || data.distribution?.length !== 5) throw Error();
      if (page && page * pageSize >= data.count) return loadPage(0, moveFocus);
      currentPage = page;
      summaries.set(id, data);
      const head = element('div', undefined, 'pure-reviews-heading');
      const title = element('h3', data.count ? 'Verified purchase reviews' : 'No reviews yet');
      head.append(title, actions());
      panel.replaceChildren(head);
      if (data.count) {
        const summary = element('p', undefined, 'pure-review-summary');
        drawSummary(summary, data);
        panel.append(summary, ratingDistribution(data));
        for (const review of data.reviews) {
          const article = element('article', undefined, 'pure-review-entry');
          const date = element('time', new Intl.DateTimeFormat(document.documentElement.lang || 'en', {dateStyle:'medium', timeZone:'UTC'}).format(new Date(review.date + 'T00:00:00Z')));
          date.dateTime = review.date;
          const meta = element('p', 'Verified purchase · ');
          meta.append(date);
          article.append(element('strong', review.rating + ' out of 5'), meta, element('p', review.feedback));
          panel.append(article);
        }
        if (page || (page + 1) * pageSize < data.count) {
          const nav = element('nav', undefined, 'pure-review-pages');
          nav.setAttribute('aria-label', 'Product review pages');
          if (page) nav.append(pageButton('Previous reviews', page - 1));
          if ((page + 1) * pageSize < data.count) nav.append(pageButton('Next reviews', page + 1));
          panel.append(nav);
        }
      } else {
        panel.append(element('p', 'Customers can share feedback about this product after delivery.'));
      }
      schema(data);
      if (moveFocus) { title.tabIndex = -1; title.focus(); }
    } catch {
      summaries.set(id, null);
      document.getElementById('pure-product-rating-schema')?.remove();
      const notice = element('p', 'Product reviews are temporarily unavailable.');
      notice.setAttribute('role', 'status');
      panel.replaceChildren(notice, pageButton('Try again', currentPage), actions());
    } finally {
      panel.removeAttribute('aria-busy');
      updateLinks();
    }
  }

  if (panel) {
    panel.textContent = 'Loading product reviews…';
    loadPage(0);
  }
  hydrateCards();
  // Native size changes, sorting and pagination can replace entire card nodes.
  const cardUpdates = new MutationObserver(records => {
    const hasNewRatings = records.some(record => Array.from(record.addedNodes).some(node =>
      node.nodeType === 1 && (node.matches('[data-product-rating]') || node.querySelector('[data-product-rating]'))));
    if (hasNewRatings) hydrateCards();
  });
  cardUpdates.observe(document.querySelector('main') || document.body, {childList:true, subtree:true});
  document.addEventListener('pure:products-rendered', hydrateCards);
})();
