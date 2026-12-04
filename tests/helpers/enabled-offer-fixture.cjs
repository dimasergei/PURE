'use strict';

// Exercise the prior campaign configuration, including invoices created under it.
// Node's test runner isolates each suite in its own process.
const {before, after} = require('node:test');
const {promotions} = require('../../config/checkout.json');
const original = promotions.paused;
before(() => { promotions.paused = false; });
after(() => { promotions.paused = original; });
