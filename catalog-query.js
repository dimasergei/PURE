(() => {
  'use strict';
  const main = document.getElementById('pure-query-main');
  if (!main) return;

  // The server-rendered document and supplier link also work without scripting.
  main.addEventListener('click', event => {
    const button = event.target.closest('[data-preview-report]');
    if (!button) return;
    const cell = button.closest('td');
    const source = cell.querySelector('a[href]');
    const sheets = cell.querySelectorAll('.coa-image-sheets img');
    if (!source && !sheets.length) return;
    const dialog = document.createElement('dialog');
    if (typeof dialog.showModal !== 'function') {
      if (sheets.length) cell.querySelector('.coa-image-sheets').open = true;
      else location.assign(source.href);
      return;
    }
    dialog.className = 'ap-coa-dialog';
    dialog.setAttribute('aria-labelledby', 'query-document-title');
    const bar = document.createElement('div');
    bar.className = 'ap-coa-viewer-bar';
    const heading = document.createElement('h2');
    heading.id = 'query-document-title';
    const labelCells = button.closest('tr').querySelectorAll('th a, th small');
    heading.textContent = 'Report for ' + [...labelCells].map(label => label.textContent.trim()).join(' · ');
    const close = document.createElement('button');
    close.className = 'ap-button ap-button-small';
    close.type = 'button';
    close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    bar.append(heading, close);
    dialog.append(bar);
    if (source) {
      const fallback = source.cloneNode(true);
      fallback.className = 'ap-coa-viewer-context';
      dialog.append(fallback);
    }
    if (sheets.length) {
      const pages = document.createElement('div');
      pages.className = 'ap-coa-image-pages';
      for (const sheet of sheets) pages.append(sheet.cloneNode());
      dialog.append(pages);
    } else {
      const viewer = document.createElement('iframe');
      viewer.src = source.href;
      viewer.title = heading.textContent;
      viewer.referrerPolicy = 'no-referrer';
      dialog.append(viewer);
    }
    dialog.addEventListener('close', () => {
      dialog.remove();
      button.focus();
    }, {once:true});
    document.body.append(dialog);
    dialog.showModal();
    close.focus();
  });
})();
