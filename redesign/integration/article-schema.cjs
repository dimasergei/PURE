'use strict';

// Packaged guides used a single Article as both the document and the work.
// Breadcrumbs describe the WebPage; citations describe the published Article.
function normalizeGuideGraph(nodes, canonical, origin) {
  const article = nodes.find(node => node['@type'] === 'Article' && node.breadcrumb);
  if (!article) return;
  const url = origin + canonical;
  const pageId = url + '#page';
  const articleId = url + '#article';
  const publisher = origin + '/#organization';
  const website = origin + '/#website';
  const page = {
    '@type':'WebPage', '@id':pageId, url, name:article.name || article.headline,
    inLanguage:article.inLanguage, isPartOf:{'@id':website},
    mainEntity:{'@id':articleId}, breadcrumb:article.breadcrumb
  };
  delete article.breadcrumb;
  article['@id'] = articleId;
  article.mainEntityOfPage = {'@id':pageId};
  article.publisher = {'@id':publisher};
  nodes.push(page);
  if (!nodes.some(node => node['@id'] === publisher)) {
    nodes.push({'@type':'Organization', '@id':publisher, name:'PURE', url:origin + '/'});
  }
  if (!nodes.some(node => node['@id'] === website)) {
    nodes.push({'@type':'WebSite', '@id':website, name:'PURE', url:origin + '/', inLanguage:['en-US','en-CA','fr-CA'], publisher:{'@id':publisher}});
  }
}
module.exports = {normalizeGuideGraph};
