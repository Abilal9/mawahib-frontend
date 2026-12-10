import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./ts-selftest-loader.mjs', import.meta.url), {
  parentURL: import.meta.url,
});

const {
  createSubmissionGate,
  displayedRevisionIsStale,
  withDisplayedRevision,
  workRequestActionNotice,
} = await import('../src/utils/workRequestRevision.ts');

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Error classification.
assert.equal(workRequestActionNotice({ status: 409, code: 'WORK_REQUEST_CHANGED' }), 'changed');
assert.equal(workRequestActionNotice({ status: 409, code: 'LISTING_CHANGED' }), 'changed');
assert.equal(workRequestActionNotice({ status: 426, code: 'APP_UPDATE_REQUIRED' }), 'update_required');
assert.equal(workRequestActionNotice({ status: 426 }), 'update_required');
assert.equal(workRequestActionNotice({ status: 409, message: 'already has an engagement' }), null);
assert.equal(workRequestActionNotice(new Error('offline')), null);
assert.equal(workRequestActionNotice(undefined), null);

assert.equal(displayedRevisionIsStale(3, 3), false);
assert.equal(displayedRevisionIsStale(3, 5), true);
assert.equal(displayedRevisionIsStale(undefined, 5), false, 'non-negotiation confirms are never invalidated');

assert.deepEqual(withDisplayedRevision(4), { expectedRevision: 4 });
assert.deepEqual(withDisplayedRevision(4, { comment: 'x' }), { comment: 'x', expectedRevision: 4 });
assert.deepEqual(
  withDisplayedRevision(4, { expectedRevision: 9 }),
  { expectedRevision: 4 },
  'the displayed revision always wins over anything else in the body',
);

// A server that behaves like the backend: revision bumps on every negotiation write.
function fakeServer() {
  const state = { revision: 0, status: 'pending', proposed: null, accepted: 0, events: [] };
  const conflict = () => Object.assign(new Error('changed'), { status: 409, code: 'WORK_REQUEST_CHANGED' });
  return {
    state,
    get: () => ({ revision: state.revision, status: state.status, proposed: state.proposed }),
    propose(amount) {
      state.proposed = amount;
      state.status = 'changes_requested';
      state.revision += 1;
    },
    cancelProposal() {
      state.proposed = null;
      state.status = 'pending';
      state.revision += 1;
    },
    async acceptChanges(body) {
      if (body.expectedRevision === undefined) {
        throw Object.assign(new Error('update'), { status: 426, code: 'APP_UPDATE_REQUIRED' });
      }
      if (body.expectedRevision !== state.revision) throw conflict();
      if (state.status !== 'changes_requested') throw conflict();
      state.status = 'pending_payment';
      state.accepted = state.proposed;
      state.revision += 1;
      state.events.push('changes_accepted');
      return { accepted: state.accepted };
    },
  };
}

{
  const server = fakeServer();
  server.propose(500);
  const shown = server.get();
  assert.equal(shown.proposed, 500);

  // The counterparty replaces the offer while the confirm sheet is open.
  server.cancelProposal();
  server.propose(900);
  assert.equal(server.get().status, shown.status, 'same status, different terms');
  assert.equal(displayedRevisionIsStale(shown.revision, server.get().revision), true);

  // Stale displayed revision is refused; nothing is accepted.
  const stale = await server.acceptChanges(withDisplayedRevision(shown.revision)).catch((e) => e);
  assert.equal(workRequestActionNotice(stale), 'changed');
  assert.equal(server.state.accepted, 0);
  assert.equal(server.state.status, 'changes_requested');

  // Missing revision cannot bypass the check.
  const missing = await server.acceptChanges({}).catch((e) => e);
  assert.equal(workRequestActionNotice(missing), 'update_required');
  assert.equal(server.state.accepted, 0);

  // After review, an explicit acceptance with the newly displayed revision works.
  const reviewed = server.get();
  assert.equal(reviewed.proposed, 900);
  const ok = await server.acceptChanges(withDisplayedRevision(reviewed.revision));
  assert.equal(ok.accepted, 900);

  // Retrying the successful action is a conflict, never a second acceptance.
  const retry = await server.acceptChanges(withDisplayedRevision(reviewed.revision)).catch((e) => e);
  assert.equal(workRequestActionNotice(retry), 'changed');
  assert.deepEqual(server.state.events, ['changes_accepted']);
}

{
  // Double taps run the action once.
  const gate = createSubmissionGate();
  let calls = 0;
  let release;
  const first = gate.run(() => new Promise((resolve) => { calls += 1; release = resolve; }));
  assert.equal(gate.active, true);
  const second = await gate.run(async () => { calls += 1; });
  assert.deepEqual(second, { ran: false });
  release('done');
  assert.deepEqual(await first, { ran: true, value: 'done' });
  assert.equal(gate.active, false);
  assert.equal(calls, 1);

  // A failed action releases the gate so the user can act again after review.
  await gate.run(async () => { throw new Error('boom'); }).catch(() => undefined);
  assert.equal(gate.active, false);
}

// Every revision-sensitive API call sends the displayed revision.
const api = read('src/services/workRequestApi.ts');
for (const method of ['accept', 'requestChanges', 'acceptChanges', 'declineChanges', 'cancelChanges', 'withdraw']) {
  const start = api.indexOf(`  ${method}(\n`) >= 0 ? api.indexOf(`  ${method}(\n`) : api.indexOf(`  ${method}(id`);
  assert.ok(start >= 0, `${method} exists`);
  const body = api.slice(start, api.indexOf('\n  },', start));
  assert.match(body, /expectedRevision: number\b/, `${method} requires a revision`);
  assert.match(body, /withDisplayedRevision\(expectedRevision/, `${method} sends it`);
  assert.doesNotMatch(body, /\.get\(|apiRequest<ApiWorkRequest>\(`\/work-requests\/\$\{id\}`\)/, `${method} never fetches first`);
}

// The detail screen captures the revision when an action is queued.
const screen = read('src/screens/jobs/WorkRequestDetailScreen.tsx');
for (const call of [
  'acceptRequest(request.id, revision)',
  'acceptChanges(request.id, revision)',
  'declineChanges(request.id, revision, comment)',
  'rejectRequest(request.id, revision, comment)',
  'cancelChanges(request.id, revision)',
  'withdrawRequest(request.id, revision)',
  'requestChanges(request.id, revision, proposedTerms, comment)',
]) {
  assert.ok(screen.includes(call), `detail screen submits the captured revision: ${call}`);
}
assert.ok(screen.includes('changesRevisionRef.current = request.revision'), 'changes sheet captures the revision it opened on');
assert.ok(screen.includes('const revision = changesRevisionRef.current;'), 'changes submit uses the sheet revision');
assert.ok(screen.includes('displayedRevisionIsStale(pending.revision, request.revision)'), 'confirm re-checks before running');
assert.ok(screen.includes('actionGate.run('), 'actions go through the submission gate');
const conflictBranch = screen.slice(screen.indexOf("if (notice === 'changed')"), screen.indexOf("if (notice === 'update_required')"));
assert.ok(conflictBranch.includes('load({ silent: true })'), 'a conflict refreshes in place');
assert.doesNotMatch(conflictBranch, /action\(|runAction\(|pending\.run/, 'a conflict never resubmits');

// Notifications never accept terms that are not on screen.
const notifications = read('src/screens/home/NotificationsScreen.tsx');
assert.doesNotMatch(notifications, /acceptRequest/, 'inline Accept opens the request instead of accepting');
assert.ok(notifications.includes('onAccept={() => openNotification(item)}'), 'inline Accept opens the request like tapping the row');

// Localized wording exists in both languages.
const catalog = read('src/i18n/catalogs/work.ts');
for (const key of ['work.changedTitle', 'work.changedBody', 'work.termsUpdatedTitle', 'work.termsUpdatedBody', 'work.updateRequiredTitle', 'work.updateRequiredBody']) {
  assert.equal(catalog.split(`'${key}'`).length - 1, 2, `${key} has English and Arabic copy`);
}

console.log('work-request-revision selftest passed');
