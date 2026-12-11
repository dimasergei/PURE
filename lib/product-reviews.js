'use strict';

const catalog = new Map(require('./catalog.json').map(product => [product.id, product]));
const states = new Set(['pending', 'approved', 'rejected']);
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function fail(status, message) {
  throw Object.assign(new Error(message), {status});
}

function product(id) {
  if (!catalog.has(id)) fail(400, 'Choose an active catalog product.');
  return catalog.get(id);
}

function offset(params) {
  const value = params.get('offset') || '0';
  if (!/^\d{1,9}$/.test(value)) fail(400, 'Invalid page.');
  return Number(value);
}

async function rpc(db, name, args) {
  const result = await db.rpc(name, args);
  if (result.error?.code === '22023') fail(409, 'This review is unavailable or its status has changed.');
  if (result.error || result.data == null) fail(503, 'Product reviews are temporarily unavailable.');
  return result.data;
}

async function read(req, res, params, deps = {}) {
  if (req.method !== 'GET') return res.status(405).json({error: 'Method not allowed.'});
  try {
    const db = deps.db || require('./inventory-db').inventoryDb();
    let result;
    if (params.get('reviews') === 'products') {
      const ids = [...new Set((params.get('ids') || '').split(','))];
      if (ids.length > 60) fail(400, 'Choose up to 60 products.');
      ids.forEach(product);
      result = await rpc(db, 'commerce_product_review_summaries', {p_products: ids});
    } else {
      const id = product(params.get('id')).id;
      const sort = params.get('sort') || 'newest', stars = params.get('stars') || '0';
      if (!['newest','oldest','highest','lowest'].includes(sort) || !/^[0-5]$/.test(stars)) fail(400,'Choose a valid review order and rating.');
      result = await rpc(db, 'commerce_filtered_product_reviews', {p_product:id,p_offset:offset(params),p_sort:sort,p_stars:Number(stars)});
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error.status || 503).json({error: error.status === 400 ? error.message : 'Product reviews are temporarily unavailable.'});
  }
}

async function customer(db, customerId, body) {
  const item = product(body.product_id);
  const args = {p_customer: customerId, p_product: item.id};
  if (body.action === 'product_eligibility') {
    return {...await rpc(db, 'commerce_product_review_eligibility', args), name: item.name};
  }
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5 || typeof body.feedback !== 'string') {
    fail(400, 'Choose a rating and enter your feedback.');
  }
  const feedback = body.feedback.trim();
  if (!feedback || [...feedback].length > 1500 || feedback.includes('\u0000')) fail(400, 'Enter feedback of up to 1,500 characters.');
  return rpc(db, 'commerce_submit_product_review', {...args, p_rating: body.rating, p_feedback: feedback});
}

async function queue(db, params) {
  const status = params.get('status') || 'pending';
  if (!states.has(status)) fail(400, 'Invalid review status.');
  const rows = await rpc(db, 'commerce_product_review_queue', {p_status: status, p_offset: offset(params)});
  return {reviews: rows.slice(0, 25), has_more: rows.length > 25};
}

async function moderate(db, body) {
  if (!UUID.test(body.id || '') || !states.has(body.previous) || !['approved', 'rejected'].includes(body.status) || body.status === body.previous) {
    fail(400, 'Invalid moderation action.');
  }
  return rpc(db, 'commerce_moderate_product_review', {p_id: body.id, p_previous: body.previous, p_status: body.status});
}

module.exports = {read, customer, queue, moderate};
