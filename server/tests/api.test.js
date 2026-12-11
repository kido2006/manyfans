import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

// Run against isolated in-memory SQLite database!
process.env.TEST_DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test-secret-key-for-manyfans-suite';
process.env.ENABLE_DEV_SANDBOX = 'true';

const { initDatabase } = await import('../src/db/init.js');
const { closeDb } = await import('../src/db/connection.js');
const { createApp } = await import('../src/app.js');

let server;
let baseUrl;

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
}

before(async () => {
  initDatabase({ seed: true });
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  closeDb();
});

test('Health check & seeded public catalogue (C1) and comparison rules (C2)', async () => {
  const h = await api('/health');
  assert.equal(h.status, 200);
  assert.equal(h.data.status, 'ok');

  const fans = await api('/fans');
  assert.equal(fans.status, 200);
  assert.equal(fans.data.models.length, 6);
  // Deactivated SKU MF-P1-G1 must NOT appear on public storefront
  const allPublicSkus = fans.data.models.flatMap((m) => m.variants.map((v) => v.sku));
  assert.equal(allPublicSkus.includes('MF-P1-G1'), false);

  // Filter by noise <= 14 dB
  const quiet = await api('/fans?maxNoise=14');
  assert.equal(quiet.status, 200);
  assert.equal(quiet.data.models.length, 2); // P1 & D2

  // C2 compare validation: 1 model rejected, duplicates rejected, 3 models accepted
  const bad1 = await api('/fans/compare?ids=1');
  assert.equal(bad1.status, 400);
  const badDup = await api('/fans/compare?ids=1,1');
  assert.equal(badDup.status, 400);
  const bad4 = await api('/fans/compare?ids=1,2,3,4');
  assert.equal(bad4.status, 400);
  const ok3 = await api('/fans/compare?ids=1,2,3');
  assert.equal(ok3.status, 200);
  assert.equal(ok3.data.models.length, 3);
  assert.equal(ok3.data.best.batteryHours, 24);
});

test('U1 + S1 registration with simulated email failure, retry loop, activation, single-use token, U2/U3/U4/U5', async () => {
  // Enable S1 failure simulation (tests sd U1 retry loop!)
  await api('/dev/email-failure', { method: 'POST', body: { simulateFailure: true } });

  const reg = await api('/auth/register', {
    method: 'POST',
    body: { display_name: 'Test Buyer', email: 'buyer.test@manyfans.vn', password: 'Password@123' },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.status, 'Pending');
  assert.equal(reg.data.emailSent, false);
  assert.equal(reg.data.canRetry, true);

  // Pending account cannot log in (U2 rule 2a)
  const pendingLogin = await api('/auth/login', {
    method: 'POST',
    body: { email: 'buyer.test@manyfans.vn', password: 'Password@123' },
  });
  assert.equal(pendingLogin.status, 403);
  assert.equal(pendingLogin.data.code, 'ACCOUNT_PENDING');

  // Restore Email Service & retry verification resend (sd U1 loop)
  await api('/dev/email-failure', { method: 'POST', body: { simulateFailure: false } });
  const resend = await api('/auth/resend-verification', {
    method: 'POST',
    body: { email: 'buyer.test@manyfans.vn' },
  });
  assert.equal(resend.status, 200);
  assert.equal(resend.data.emailSent, true);
  assert.ok(resend.data.devVerifyUrl);

  const token = new URL(`http://x${resend.data.devVerifyUrl}`).searchParams.get('token');
  const ver = await api('/auth/verify-email', { method: 'POST', body: { token } });
  assert.equal(ver.status, 200);
  assert.equal(ver.data.verified, true);

  // Re-using same single-use token fails!
  const verAgain = await api('/auth/verify-email', { method: 'POST', body: { token } });
  assert.equal(verAgain.status, 400);

  // Log in (U2)
  const loginRes = await api('/auth/login', {
    method: 'POST',
    body: { email: 'buyer.test@manyfans.vn', password: 'Password@123' },
  });
  assert.equal(loginRes.status, 200);
  const jwt = loginRes.data.token;

  // Update profile (U5)
  const prof = await api('/auth/profile', {
    method: 'PUT',
    token: jwt,
    body: { display_name: 'Test Buyer Updated', phone: '0909 111 222', default_address: '10 Le Loi, HCMC' },
  });
  assert.equal(prof.status, 200);
  assert.equal(prof.data.user.display_name, 'Test Buyer Updated');

  // Log out (U3) revokes session immediately
  await api('/auth/logout', { method: 'POST', token: jwt });
  const meAfterLogout = await api('/auth/me', { token: jwt });
  assert.equal(meAfterLogout.status, 401);

  // U4 forgot password: unknown email returns generic 200 acknowledgement without leaking token
  const unk = await api('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'doesnotexist@example.com' },
  });
  assert.equal(unk.status, 200);
  assert.equal(unk.data.devResetUrl, undefined);

  // Known active account receives reset link and changes password
  const fp = await api('/auth/forgot-password', {
    method: 'POST',
    body: { email: 'buyer.test@manyfans.vn' },
  });
  assert.equal(fp.status, 200);
  assert.ok(fp.data.devResetUrl);
  const rTok = new URL(`http://x${fp.data.devResetUrl}`).searchParams.get('token');
  const rp = await api('/auth/reset-password', {
    method: 'POST',
    body: { token: rTok, password: 'NewPassword@456' },
  });
  assert.equal(rp.status, 200);

  const loginNew = await api('/auth/login', {
    method: 'POST',
    body: { email: 'buyer.test@manyfans.vn', password: 'NewPassword@456' },
  });
  assert.equal(loginNew.status, 200);
});

test('C3 Cart, C4+S2 Atomic checkout, Payment webhook (mismatch, match, duplicate, cancelled), C5 ownership, C6 cancel', async () => {
  const quan = (
    await api('/auth/login', {
      method: 'POST',
      body: { email: 'minhquan@manyfans.vn', password: 'Customer@123' },
    })
  ).data.token;
  const bao = (
    await api('/auth/login', {
      method: 'POST',
      body: { email: 'bao.tran@gmail.com', password: 'Customer@123' },
    })
  ).data.token;

  // C5 strict ownership check: Bao cannot view Quan's order MF-2026-0851
  const cross = await api('/orders/MF-2026-0851', { token: bao });
  assert.equal(cross.status, 403);

  // Pre-seeded cart has 2 items (13,100,000 VND)
  const cart = await api('/cart', { token: quan });
  assert.equal(cart.status, 200);
  assert.equal(cart.data.subtotal, 13100000);

  // Checkout via Bank Transfer
  const placed = await api('/orders', {
    method: 'POST',
    token: quan,
    body: {
      recipient: 'Nguyen Minh Quan',
      phone: '0908 123 456',
      address: 'Floor 12, Bitexco Tower, HCMC',
      shipping_area: 'metro',
      payment_method: 'Transfer',
    },
  });
  assert.equal(placed.status, 201);
  const orderNo = placed.data.order.order_no;
  assert.equal(placed.data.order.status, 'Awaiting payment');
  assert.equal(placed.data.order.total, 13135000);

  // Cart cleared automatically
  const cartAfter = await api('/cart', { token: quan });
  assert.equal(cartAfter.data.items.length, 0);

  // Shortfall webhook keeps order Awaiting payment
  const shortWh = await api('/payments/webhook', {
    method: 'POST',
    body: { order_no: orderNo, amount: 13000000, receipt_ref: 'VCB-SHORT-01' },
  });
  assert.equal(shortWh.data.outcome, 'unmatched');

  // Exact webhook confirms payment & moves order to Ready for dispatch
  const okWh = await api('/payments/webhook', {
    method: 'POST',
    body: { order_no: orderNo, amount: 13135000, receipt_ref: 'VCB-OK-01' },
  });
  assert.equal(okWh.data.outcome, 'verified');
  assert.equal(okWh.data.order.status, 'Ready for dispatch');
  assert.equal(okWh.data.order.payment.status, 'Paid');

  // Duplicate webhook safely ignored
  const dupWh = await api('/payments/webhook', {
    method: 'POST',
    body: { order_no: orderNo, amount: 13135000, receipt_ref: 'VCB-OK-01' },
  });
  assert.equal(dupWh.data.outcome, 'duplicate_ignored');

  // Cancel paid order before dispatch (C6) releases stock & queues Refund (return_id = null)
  const canc = await api(`/orders/${orderNo}/cancel`, {
    method: 'POST',
    token: quan,
    body: { reason: 'Testing paid cancellation refund rule' },
  });
  assert.equal(canc.status, 200);
  assert.equal(canc.data.refundQueued, true);
  assert.equal(canc.data.order.status, 'Cancelled');
  assert.equal(canc.data.order.refund.status, 'Pending');
  assert.equal(canc.data.order.refund.return_id, null);

  // Late transfer to a cancelled order NEVER reopens it!
  const lateWh = await api('/payments/webhook', {
    method: 'POST',
    body: { order_no: orderNo, amount: 13135000, receipt_ref: 'VCB-LATE-99' },
  });
  assert.equal(lateWh.data.outcome, 'rejected_cancelled');
  const checkCanc = await api(`/orders/${orderNo}`, { token: quan });
  assert.equal(checkCanc.data.order.status, 'Cancelled');

  // Cannot cancel already-dispatched order MF-2026-0845
  const badCanc = await api('/orders/MF-2026-0845/cancel', { method: 'POST', token: quan });
  assert.equal(badCanc.status, 409);
});

test('Admin A1-A7: guards, idempotency, COD post-delivery lock, whole-order return inspection, last-admin guard, A7 net revenue', async () => {
  const admin = (
    await api('/auth/login', {
      method: 'POST',
      body: { email: 'khoi.nguyen@manyfans.vn', password: 'Admin@12345' },
    })
  ).data.token;

  // A2: Duplicate receipt reference rejected
  const rec1 = await api('/admin/inventory/receipt', {
    method: 'POST',
    token: admin,
    body: { sku: 'MF-W4-WHT', quantity: 5, event_ref: 'REC-TEST-001', reason: 'Restock batch' },
  });
  assert.equal(rec1.status, 201);
  const recDup = await api('/admin/inventory/receipt', {
    method: 'POST',
    token: admin,
    body: { sku: 'MF-W4-WHT', quantity: 5, event_ref: 'REC-TEST-001', reason: 'Duplicate attempt' },
  });
  assert.equal(recDup.status, 409);

  // A2: Reservation guard — MF-B3-SLV has on_hand=6, reserved=1; reducing by -6 must FAIL (new on_hand=0 < reserved=1)
  const badAdj = await api('/admin/inventory/adjustment', {
    method: 'POST',
    token: admin,
    body: { sku: 'MF-B3-SLV', delta: -6, event_ref: 'ADJ-BAD-1', reason: 'Invalid over-reduction' },
  });
  assert.equal(badAdj.status, 409);
  assert.equal(badAdj.data.code, 'BELOW_RESERVED');

  // A3: COD collection locked on Dispatched (undelivered) order MF-2026-0845
  const earlyCod = await api('/admin/orders/MF-2026-0845/cod', {
    method: 'POST',
    token: admin,
    body: { amount: 9815000, receipt_ref: 'COD-EARLY' },
  });
  assert.equal(earlyCod.status, 409);

  // A3: Record COD collection on Delivered order MF-2026-0841 (wrong amount rejected, exact accepted)
  const wrongCod = await api('/admin/orders/MF-2026-0841/cod', {
    method: 'POST',
    token: admin,
    body: { amount: 4000000, receipt_ref: 'COD-GHTK-841' },
  });
  assert.equal(wrongCod.status, 400);
  const okCod = await api('/admin/orders/MF-2026-0841/cod', {
    method: 'POST',
    token: admin,
    body: { amount: 4925000, receipt_ref: 'COD-GHTK-841' },
  });
  assert.equal(okCod.status, 200);
  assert.equal(okCod.data.order.payment.status, 'Paid');

  // A4: Whole-order return flow on MF-2026-0833 (return_id=1 seeded as Submitted)
  const casesBefore = await api('/admin/returns', { token: admin });
  const retCase = casesBefore.data.cases.find((c) => c.order_no === 'MF-2026-0833');
  assert.ok(retCase);

  // Reject without reason fails
  const badRej = await api(`/admin/returns/${retCase.return_id}/decision`, {
    method: 'POST',
    token: admin,
    body: { decision: 'Rejected', decision_note: '' },
  });
  assert.equal(badRej.status, 400);

  // Approve
  const appRet = await api(`/admin/returns/${retCase.return_id}/decision`, {
    method: 'POST',
    token: admin,
    body: { decision: 'Approved', decision_note: 'Eligible within 7-day policy' },
  });
  assert.equal(appRet.status, 200);

  // Partial inspection keeps case open (Approved) without restocking!
  const partInsp = await api(`/admin/returns/${retCase.return_id}/inspect`, {
    method: 'POST',
    token: admin,
    body: {
      lines: [
        { sku: 'MF-D2-BLK', received_qty: 1, saleable_qty: 1 },
        { sku: 'MF-B3-BLK', received_qty: 0, saleable_qty: 0 },
      ],
    },
  });
  assert.equal(partInsp.status, 200);
  assert.equal(partInsp.data.completed, false);

  // Complete inspection marks Inspected, restocks saleable once, opens pending refund
  const fullInsp = await api(`/admin/returns/${retCase.return_id}/inspect`, {
    method: 'POST',
    token: admin,
    body: {
      lines: [
        { sku: 'MF-D2-BLK', received_qty: 1, saleable_qty: 1 },
        { sku: 'MF-B3-BLK', received_qty: 1, saleable_qty: 1 },
      ],
    },
  });
  assert.equal(fullInsp.status, 200);
  assert.equal(fullInsp.data.completed, true);
  assert.equal(fullInsp.data.restockedTotal, 2);

  // Second inspection blocked (never restocks twice)
  const dupInsp = await api(`/admin/returns/${retCase.return_id}/inspect`, {
    method: 'POST',
    token: admin,
    body: {
      lines: [
        { sku: 'MF-D2-BLK', received_qty: 1, saleable_qty: 1 },
        { sku: 'MF-B3-BLK', received_qty: 1, saleable_qty: 1 },
      ],
    },
  });
  assert.equal(dupInsp.status, 409);

  // Refund pre-dispatch cancellation MF-2026-0836 (must NOT reduce net revenue in A7!)
  const repBefore = await api('/admin/reports', { token: admin });
  const refCancel = await api('/admin/refunds/MF-2026-0836', {
    method: 'POST',
    token: admin,
    body: { paid_amount: 6185000, payout_ref: 'REF-CANCEL-836' },
  });
  assert.equal(refCancel.status, 200);

  const repAfterCancelRefund = await api('/admin/reports', { token: admin });
  assert.equal(repAfterCancelRefund.data.sales.net_revenue, repBefore.data.sales.net_revenue);
  assert.equal(repAfterCancelRefund.data.sales.excluded_cancellation_refunds.total, 6185000);

  // A5: Last active administrator safeguard
  const accList = await api('/admin/accounts', { token: admin });
  const khoi = accList.data.accounts.find((a) => a.email === 'khoi.nguyen@manyfans.vn');
  const blockDisable = await api(`/admin/accounts/${khoi.account_id}`, {
    method: 'PATCH',
    token: admin,
    body: { status: 'Disabled' },
  });
  assert.equal(blockDisable.status, 409);
  assert.equal(blockDisable.data.code, 'LAST_ACTIVE_ADMIN');

  // A6: Store policy requires at least one payment method
  const badPol = await api('/admin/policies', {
    method: 'POST',
    token: admin,
    body: { default_fee: 40000, return_days: 14, allow_cod: false, allow_transfer: false },
  });
  assert.equal(badPol.status, 400);

  const okPol = await api('/admin/policies', {
    method: 'POST',
    token: admin,
    body: { default_fee: 40000, return_days: 14, allow_cod: true, allow_transfer: true },
  });
  assert.equal(okPol.status, 201);
  assert.equal(okPol.data.policy.return_days, 14);
  // Existing order MF-2026-0842 still keeps original 7-day policy snapshot!
  const oldOrd = await api('/orders/MF-2026-0842', { token: admin });
  assert.equal(oldOrd.data.order.policy_snapshot.return_days, 7);

  // A7: Date range validation
  const badRep = await api('/admin/reports?from=2026-12-31&to=2026-01-01', { token: admin });
  assert.equal(badRep.status, 400);
});

test('C7 Whole-order return window & duplicate block, A1 price audit & soft-deactivate, A5 immediate session revocation', async () => {
  const admin = (
    await api('/auth/login', {
      method: 'POST',
      body: { email: 'khoi.nguyen@manyfans.vn', password: 'Admin@12345' },
    })
  ).data.token;
  const quan = (
    await api('/auth/login', {
      method: 'POST',
      body: { email: 'minhquan@manyfans.vn', password: 'Customer@123' },
    })
  ).data.token;
  const bao = (
    await api('/auth/login', {
      method: 'POST',
      body: { email: 'bao.tran@gmail.com', password: 'Customer@123' },
    })
  ).data.token;

  // C7: Late return on MF-2026-0838 (delivered 18 days ago, 7-day policy) must be rejected
  const lateFd = new FormData();
  lateFd.append('reason', 'Trying to return after return window closed');
  const lateRet = await api('/orders/MF-2026-0838/return', { method: 'POST', token: bao, body: lateFd });
  assert.equal(lateRet.status, 409);
  assert.equal(lateRet.data.code, 'RETURN_WINDOW_EXPIRED');

  // C7: Eligible return on MF-2026-0842 (delivered 4 days ago) succeeds with evidence note
  const okFd = new FormData();
  okFd.append('reason', 'Faint rattle sound when oscillating at speed 3');
  okFd.append('evidence_note', 'video_rattle_0842.mp4');
  const okRet = await api('/orders/MF-2026-0842/return', { method: 'POST', token: quan, body: okFd });
  assert.equal(okRet.status, 201);

  // C7: Duplicate active return blocked by case_slot = 1
  const dupFd = new FormData();
  dupFd.append('reason', 'Duplicate whole-order return attempt');
  const dupRet = await api('/orders/MF-2026-0842/return', { method: 'POST', token: quan, body: dupFd });
  assert.equal(dupRet.status, 409);
  assert.equal(dupRet.data.code, 'DUPLICATE_RETURN');

  // A1: Soft-deactivate SKU & verify Price/Status Audit Log records it while preserving order history
  const catBefore = await api('/admin/catalogue', { token: admin });
  const tog = await api('/admin/variants/MF-P2-BLK/status', {
    method: 'PATCH',
    token: admin,
    body: { active: false, note: 'Temporary pause for test' },
  });
  assert.equal(tog.status, 200);
  const catAfter = await api('/admin/catalogue', { token: admin });
  assert.ok(catAfter.data.auditLog.length > catBefore.data.auditLog.length);
  assert.equal(catAfter.data.auditLog[0].action, 'StatusChanged');

  // A5: Disabling Bao IMMEDIATELY revokes Bao's active session!
  const accs = await api('/admin/accounts', { token: admin });
  const baoAcc = accs.data.accounts.find((a) => a.email === 'bao.tran@gmail.com');
  const dis = await api(`/admin/accounts/${baoAcc.account_id}`, {
    method: 'PATCH',
    token: admin,
    body: { status: 'Disabled' },
  });
  assert.equal(dis.status, 200);
  assert.ok(dis.data.revokedSessions >= 1);

  const baoMe = await api('/auth/me', { token: bao });
  assert.equal(baoMe.status, 401);
});
