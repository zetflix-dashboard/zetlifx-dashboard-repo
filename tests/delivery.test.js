import test from 'node:test';
import assert from 'node:assert/strict';
import { checkState, pagesState, deliver, queueFailure } from '../scripts/delivery.mjs';
const checks = (conclusion) => ['check', 'scope'].map((name) => ({ name, conclusion }));
test('missing, skipped, neutral and stale checks cannot approve delivery', () => {
  for (const value of ['SKIPPED', 'NEUTRAL', 'IN_PROGRESS'])
    assert.equal(checkState(checks(value)), 'pending');
  assert.equal(checkState([]), 'pending');
  assert.equal(checkState(checks('SUCCESS')), 'success');
  assert.equal(checkState(checks('FAILURE')), 'failure');
  assert.equal(
    checkState([
      ...checks('FAILURE').map((c) => ({ ...c, startedAt: '2026-01-01' })),
      ...checks('SUCCESS').map((c) => ({ ...c, startedAt: '2026-01-02' })),
    ]),
    'success',
  );
});
test('Pages must succeed for the actual merged SHA and latest attempt', () => {
  const run = {
    id: 1,
    name: 'Deploy dashboard to GitHub Pages',
    head_sha: 'old',
    status: 'completed',
    conclusion: 'success',
  };
  assert.equal(pagesState([run], 'new'), 'pending');
  assert.equal(pagesState([run, { ...run, id: 2, conclusion: 'failure' }], 'old'), 'failure');
});
test('delivery revalidates a changed head, enqueues once per head and waits for Pages', async () => {
  let clock = 0,
    index = 0;
  const enqueued = [];
  const open = (sha) => ({ state: 'OPEN', headRefOid: sha, statusCheckRollup: checks('SUCCESS') });
  const pulls = [
    open('a'),
    open('a'),
    open('b'),
    { state: 'MERGED', mergeCommit: { oid: 'merged' }, url: 'pr' },
  ];
  const result = await deliver(
    { repo: 'o/r', pr: '1', merge: true },
    {
      now: () => clock,
      wait: async () => {
        clock++;
      },
      log: () => {},
      pull: async () => pulls[index++],
      enqueue: async (r, p, sha) => enqueued.push(sha),
      runs: async () => [
        {
          id: 1,
          name: 'Deploy dashboard to GitHub Pages',
          head_sha: 'merged',
          status: 'completed',
          conclusion: 'success',
        },
      ],
    },
  );
  assert.deepEqual(enqueued, ['a', 'b']);
  assert.equal(result.sha, 'merged');
});
test('failed CI is diagnosed and never merged; timeout is not success', async () => {
  let diagnosed = false;
  await assert.rejects(
    deliver(
      { repo: 'o/r', pr: '1', merge: true },
      {
        now: () => 0,
        pull: async () => ({
          state: 'OPEN',
          headRefOid: 'a',
          statusCheckRollup: checks('FAILURE'),
        }),
        diagnose: async () => {
          diagnosed = true;
        },
        enqueue: async () => assert.fail('must not merge'),
      },
    ),
  );
  assert.equal(diagnosed, true);
  await assert.rejects(deliver({ timeoutMs: 0 }, { now: () => 0 }), /не завершена/);
});

test('a failed Pages deployment is diagnosed after merge and never reported as delivered', async () => {
  let diagnosed = false;
  await assert.rejects(
    deliver(
      { repo: 'o/r', pr: '1', merge: true },
      {
        now: () => 0,
        pull: async () => ({ state: 'MERGED', mergeCommit: { oid: 'merged' } }),
        runs: async () => [
          {
            id: 1,
            name: 'Deploy dashboard to GitHub Pages',
            head_sha: 'merged',
            status: 'completed',
            conclusion: 'failure',
          },
        ],
        diagnose: async () => {
          diagnosed = true;
        },
      },
    ),
    /Pages не опубликован/,
  );
  assert.equal(diagnosed, true);
});

test('queue failures are diagnosed for the current PR and new candidate, not an old or unrelated run', () => {
  const run = {
    id: 1,
    name: 'Check dashboard',
    head_branch: 'gh-readonly-queue/main/pr-41-abc',
    head_sha: 'bad',
    created_at: '2026-01-02T00:00:00Z',
    conclusion: 'failure',
  };
  const since = Date.parse(run.created_at);
  assert.equal(queueFailure([run], '41', since), 'bad');
  assert.equal(queueFailure([run], '42', since), null);
  assert.equal(queueFailure([run], '41', since + 10000), null);
  assert.equal(
    queueFailure([run, { ...run, id: 2, head_sha: 'new', conclusion: 'success' }], '41', since),
    null,
  );
});
