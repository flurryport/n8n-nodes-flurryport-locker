import test from 'node:test';
import assert from 'node:assert/strict';

const { describeFailure, retryAfterSeconds } = await import('../dist/nodes/FlurryPortLocker/errors.js');

test('every status maps to a reason that says what happened and what to do, never the forbidden words', () => {
  for (const [status, body] of [
    [400, { title: 'locker_run_invalid', detail: 'schema must be "locker.run/1".' }],
    [401, {}],
    [404, {}],
    [409, { title: 'locker_run_conflict', detail: 'send a new key' }],
    [410, { title: 'locker_install_revoked' }],
    [413, { title: 'locker_run_too_large' }],
    [429, {}],
    [500, {}],
    [undefined, undefined],
  ]) {
    const f = describeFailure(status, body);
    assert.equal(f.archived, false);
    assert.ok(f.reason.length > 10, `status ${status} has a reason`);
    assert.doesNotMatch(f.reason, /\b(error|problem|failure)\b/i, `status ${status}: ${f.reason}`);
  }
  assert.equal(describeFailure(400, { title: 'locker_run_invalid' }).code, 'locker_run_invalid');
  assert.equal(describeFailure(429, {}).retryable, true);
  assert.equal(describeFailure(503, {}).retryable, true);
  assert.equal(describeFailure(409, {}).retryable, false);
  assert.equal(describeFailure(undefined, undefined).retryable, true);
  assert.equal(describeFailure(undefined, undefined).code, 'network');
});

test('a run refused because recording has stopped says so, and is not called a run id conflict', () => {
  const told = describeFailure(409, {
    title: 'locker_recording_stopped',
    detail: 'Recording stopped on 2027-02-09: no Locker plan covers this account, and this run was not archived. Choose a plan and the next run is archived: https://flurryport.io/billing/locker',
  });
  assert.equal(told.archived, false);
  assert.equal(told.code, 'locker_recording_stopped');
  assert.equal(told.retryable, false);
  assert.match(told.reason, /^Recording stopped on 2027-02-09/);
  assert.match(told.reason, /Choose a plan/);
  assert.doesNotMatch(told.reason, /different document/);

  const bare = describeFailure(409, { title: 'locker_recording_stopped' });
  assert.match(bare.reason, /Recording has stopped/);
  assert.doesNotMatch(bare.reason, /error|problem|failure/i);

  assert.match(describeFailure(409, { title: 'locker_run_conflict', detail: 'send a new key' }).reason, /different document/);
});

test('Retry-After is honoured and bounded at 30 seconds', () => {
  assert.equal(retryAfterSeconds('7'), 7);
  assert.equal(retryAfterSeconds('120'), 30);
  assert.equal(retryAfterSeconds(undefined), 5);
  assert.equal(retryAfterSeconds('nope'), 5);
});
