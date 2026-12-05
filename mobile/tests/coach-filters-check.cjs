const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/utils/coachFilters.js'), 'utf8').replace(/^export /gm, '');
const api = vm.runInNewContext(source + ';({matchesFilter,searchMembers,formatRevenue})');
const now = Date.parse('2026-12-10T12:00:00Z');
const members = [
  { name: 'Amina', email: 'a@x.test', last_active: '2026-12-09', subscription_status: 'paid' },
  { name: 'Brian', email: 'b@x.test', last_active: '2026-12-03', subscription_status: 'trial' },
  { name: 'Cate', email: 'c@x.test', last_active: null, subscription_status: 'expired' },
];
const names = (q, f) => Array.from(api.searchMembers(members, q, f, now), m => m.name);
assert.deepEqual(names('', 'active'), ['Amina']);
assert.deepEqual(names('', 'inactive'), ['Brian', 'Cate']);
assert.deepEqual(names('', 'paid'), ['Amina']);
assert.deepEqual(names('', 'trial'), ['Brian']);
assert.deepEqual(names('', 'expired'), ['Cate']);
assert.deepEqual(names('b@x', 'all'), ['Brian']);
assert.equal(api.formatRevenue({}), '0');
assert.match(api.formatRevenue({ UGX: 38000, USD: 9.99 }), /UGX 38,000 \+ USD 9\.99/);
console.log('8 coach filter checks passed.');
