const assert = require('node:assert/strict'), path = require('node:path'), url = require('node:url');
(async () => {
  const file = path.resolve(__dirname, '../../supabase/functions/_shared/payments.ts');
  const { decidePayment, nextBillingDate } = await import(url.pathToFileURL(file).href);
  const now = new Date('2026-01-31T10:00:00Z');
  const row = { amount: 38000, currency: 'UGX', plan: 'monthly', status: 'pending', paid_at: null };
  const tx = { payment_status_description: 'Completed', merchant_reference: 'REF1', amount: 38000, currency: 'UGX' };
  let n = 0;
  const test = (name, fn) => { fn(); n++; console.log('PASS ' + name); };
  test('a matching completed payment activates for one month', () => {
    const d = decidePayment(row, 'REF1', tx, now);
    assert.equal(d.action, 'activate');
    assert.equal(d.update.next_billing_date, '2026-02-28T10:00:00.000Z');
  });
  test('another order\'s tracking id cannot activate this one', () =>
    assert.equal(decidePayment(row, 'REF1', { ...tx, merchant_reference: 'REF2' }, now).action, 'ignore'));
  test('underpayment and wrong currency are refused', () => {
    assert.equal(decidePayment(row, 'REF1', { ...tx, amount: 100 }, now).action, 'ignore');
    assert.equal(decidePayment(row, 'REF1', { ...tx, currency: 'USD' }, now).action, 'ignore');
    assert.equal(decidePayment(null, 'REF1', tx, now).action, 'ignore');
  });
  test('a US$ order paid in local money activates, but not for too little', () => {
    const usd = { ...row, amount: 9.99, currency: 'USD' };
    const paid = (amount, currency) => decidePayment(usd, 'REF1', { ...tx, amount, currency }, now).action;
    assert.equal(paid(9.99, 'USD'), 'activate');
    assert.equal(paid(36500, 'UGX'), 'activate');
    assert.equal(paid(1290, 'KES'), 'activate');
    assert.equal(paid(10, 'UGX'), 'ignore');
    assert.equal(paid(9.99, 'EUR'), 'ignore');
  });
  test('repeat notices neither extend nor revoke an active plan', () => {
    const active = { ...row, status: 'active', paid_at: now.toISOString() };
    assert.equal(decidePayment(active, 'REF1', tx, now).action, 'ignore');
    assert.equal(decidePayment(active, 'REF1', { ...tx, payment_status_description: 'Failed' }, now).action, 'ignore');
  });
  test('failed and pending payments never activate', () => {
    for (const [state, expected] of [['Failed', 'failed'], ['Pending', 'pending'], ['Reversed', 'pending']]) {
      assert.equal(decidePayment(row, 'REF1', { ...tx, payment_status_description: state }, now).update.status, expected);
    }
  });
  test('annual plans bill a year later, including leap day', () =>
    assert.equal(nextBillingDate('annual', new Date('2028-02-29T00:00:00Z')).toISOString(), '2029-02-28T00:00:00.000Z'));
  console.log(n + ' payment rule checks passed; live PesaPal calls were not made.');
})().catch(e => { console.error(e); process.exit(1); });
