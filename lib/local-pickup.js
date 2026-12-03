'use strict';

const {skuKey} = require('./commerce-eligibility');
const local = require('../config/local-presence.json');
const TIMEZONE = 'America/Toronto';
const address = local.public_address;
const ADDRESS = `${address.street}, ${address.city}, ${address.region} ${address.postal_code}, Canada`;
const HOURS = local.customer_hours;
const HOUR = 3600000;
const time = new Intl.DateTimeFormat('en-CA', {timeZone:TIMEZONE, year:'numeric', month:'2-digit', day:'2-digit', weekday:'long', hour:'2-digit', hourCycle:'h23'});
const dayLabel = new Intl.DateTimeFormat('en-CA', {timeZone:TIMEZONE, weekday:'short', month:'short', day:'numeric'});
const timeLabel = new Intl.DateTimeFormat('en-CA', {timeZone:TIMEZONE, hour:'numeric', hour12:true});

function slotLabel(start) {
  const from = new Date(start);
  return `${dayLabel.format(from)}, ${timeLabel.format(from)}–${timeLabel.format(+from + HOUR)} ET`;
}

function localDate(timestamp) {
  const values = Object.fromEntries(time.formatToParts(timestamp).map(({type,value}) => [type,value]));
  return {day:Date.UTC(+values.year, +values.month - 1, +values.day), weekday:values.weekday, hour:+values.hour};
}

function slots(now = new Date()) {
  const clock = +new Date(now);
  if (!Number.isFinite(clock)) throw new TypeError('Invalid pickup clock.');
  const today = localDate(clock);
  const firstDay = today.day + (today.hour >= 14 ? 24 * HOUR : 0);
  const result = [];
  // Enumerate UTC instants, then evaluate the published local calendar. DST
  // changes overnight and cannot create an invalid or duplicate daytime slot.
  for (let start = (Math.floor(clock / HOUR) + 1) * HOUR; start < clock + 8 * 24 * HOUR; start += HOUR) {
    const date = localDate(start);
    if (date.day >= firstDay + 7 * 24 * HOUR) break;
    if (date.day < firstDay) continue;
    const hours = local.opening_hours.find(row => row.days.includes(date.weekday));
    if (!hours || date.hour < parseInt(hours.opens, 10) || date.hour >= parseInt(hours.closes, 10)) continue;
    const iso = new Date(start).toISOString();
    result.push({start:iso, end:new Date(start + HOUR).toISOString(), label:slotLabel(iso)});
  }
  return result;
}

function pickupError(message, status = 409) {
  return Object.assign(new Error(message), {status, code:'PICKUP_UNAVAILABLE'});
}

function physicalLines(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 200) throw pickupError('This order cannot be collected in Waterloo.');
  return lines.map(row => {
    const line = row?.item || row;
    const id = line?.id === 'gift-bac-3' ? 'bac-3' : line?.id;
    const key = skuKey(id, line?.size);
    if (!key || !Number.isSafeInteger(line?.qty) || line.qty < 1 || line.qty > 100000) throw pickupError('Review the pickup items in your bag.');
    return {id, size:line.size, sku_key:key, qty:line.qty};
  });
}

function requirements(lines) {
  const counts = new Map();
  for (const {sku_key,qty} of physicalLines(lines)) {
    const total = qty + (counts.get(sku_key) || 0);
    if (total > 100000) throw pickupError('Review the pickup quantities in your bag.');
    counts.set(sku_key,total);
  }
  return Array.from(counts, ([sku_key,qty]) => ({sku_key,qty})).sort((a,b) => a.sku_key < b.sku_key ? -1 : 1);
}

async function availability(db, lines, now = new Date()) {
  const needed = requirements(lines);
  const {data,error} = await db.rpc('commerce_waterloo_availability', {p_items:needed});
  if (error || !Array.isArray(data)) throw pickupError('Pickup availability could not be checked. Please try again.', 503);
  const stock = new Map(data.map(row => [row?.sku_key,row?.available === true]));
  const missing = new Set(needed.filter(row => !stock.get(row.sku_key)).map(row => row.sku_key));
  const unavailable = [];
  for (const {sku_key,id,size} of physicalLines(lines)) {
    if (missing.delete(sku_key)) unavailable.push({id,size});
  }
  const windows = unavailable.length ? [] : slots(now);
  return {eligible:windows.length > 0, slots:windows, address:ADDRESS, hours:HOURS, timezone:TIMEZONE, unavailable};
}

function validateSelection(result,pickupAt) {
  const selected = result?.eligible === true && Array.isArray(result.slots) && result.slots.find(slot => slot.start === pickupAt);
  if (!selected) throw pickupError('That pickup window or item is no longer available. Choose another window or shipping.');
  return {...selected,address:ADDRESS,timezone:TIMEZONE};
}

module.exports = {ADDRESS,HOURS,TIMEZONE,availability,requirements,slots,slotLabel,validateSelection};
