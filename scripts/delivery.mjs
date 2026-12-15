import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function checkState(checks) {
  const required = ['check', 'scope'];
  const states = required.map((name) => {
    const matching = checks.filter((c) => (c.name || c.context) === name);
    if (!matching.length) return 'pending';
    const newest = matching.reduce((a, b) =>
      String(a.startedAt || a.createdAt || '') >= String(b.startedAt || b.createdAt || '') ? a : b,
    );
    const value = newest.conclusion || newest.state || newest.status;
    if (['SUCCESS', 'success'].includes(value)) return 'success';
    if (
      [
        'FAILURE',
        'failure',
        'ERROR',
        'error',
        'TIMED_OUT',
        'timed_out',
        'ACTION_REQUIRED',
        'action_required',
        'CANCELLED',
        'cancelled',
      ].includes(value)
    )
      return 'failure';
    return 'pending';
  });
  return states.includes('failure')
    ? 'failure'
    : states.every((s) => s === 'success')
      ? 'success'
      : 'pending';
}

export function pagesState(runs, sha) {
  const run = runs
    .filter((r) => r.head_sha === sha && r.name === 'Deploy dashboard to GitHub Pages')
    .sort((a, b) => b.id - a.id)[0];
  if (!run || run.status !== 'completed') return 'pending';
  return run.conclusion === 'success' ? 'success' : 'failure';
}

export function queueFailure(runs, pr, notBefore) {
  const candidates = runs
    .filter(
      (run) =>
        String(run.head_branch || '').includes('/pr-' + pr + '-') &&
        Date.parse(run.created_at) >= notBefore - 1000 &&
        ['Check dashboard', 'Scope changes'].includes(run.name),
    )
    .sort((a, b) => b.id - a.id);
  if (!candidates.length) return null;
  const sha = candidates[0].head_sha;
  const checks = candidates
    .filter((run) => run.head_sha === sha)
    .map((run) => ({
      name: run.name === 'Check dashboard' ? 'check' : 'scope',
      conclusion: run.conclusion,
      status: run.status,
      startedAt: run.created_at,
    }));
  return checkState(checks) === 'failure' ? sha : null;
}

export async function deliver(
  { repo, pr, merge = false, timeoutMs = 1800000, pollMs = 15000 },
  io,
) {
  const start = io.now();
  let requestedHead;
  let requestedAt;
  while (io.now() - start < timeoutMs) {
    const pull = await io.pull(repo, pr);
    if (pull.state === 'CLOSED') throw new Error('PR закрыт без слияния');
    if (pull.state === 'MERGED') {
      const runs = await io.runs(repo, pull.mergeCommit.oid);
      const state = pagesState(runs, pull.mergeCommit.oid);
      if (state === 'success') return { sha: pull.mergeCommit.oid, url: pull.url };
      if (state === 'failure') {
        await io.diagnose(repo, pull.mergeCommit.oid);
        throw new Error('GitHub Pages не опубликован: исправьте ошибку деплоя');
      }
      io.log('Слияние выполнено; ожидается Pages актуального merge SHA');
    } else {
      if (requestedHead === pull.headRefOid && io.queueRuns) {
        const failed = queueFailure(await io.queueRuns(repo), pr, requestedAt);
        if (failed) {
          await io.diagnose(repo, failed);
          throw new Error(
            'Проверки очереди слияния упали: исправьте интеграцию и повторите доставку',
          );
        }
      }
      const state = checkState(pull.statusCheckRollup || []);
      if (state === 'failure') {
        await io.diagnose(repo, pull.headRefOid);
        throw new Error(
          'CI актуального SHA упал: исправьте причину, отправьте исправление и повторите доставку',
        );
      }
      if (state === 'success' && !merge) return { sha: pull.headRefOid, url: pull.url };
      if (state === 'success' && requestedHead !== pull.headRefOid) {
        // gh respects required merge queues; never use --admin or bypass checks.
        requestedAt = io.now();
        await io.enqueue(repo, pr, pull.headRefOid);
        requestedHead = pull.headRefOid;
      }
      io.log('Ожидаются CI / обязательная очередь слияния: ' + pull.headRefOid);
    }
    await io.wait(pollMs);
  }
  throw new Error(
    'Доставка не завершена за отведённое время; нельзя объявлять слияние или публикацию успешными',
  );
}

function gh(args) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  });
}
export async function main(args = process.argv.slice(2)) {
  const merge = args.includes('--merge');
  const value = (flag) => args[args.indexOf(flag) + 1];
  const repo = args.includes('--repo')
    ? value('--repo')
    : 'zetflix-dashboard/zetlifx-dashboard-repo';
  const pr = args.includes('--pr') ? value('--pr') : '';
  if (!/^\d+$/.test(pr) || !/^[\w.-]+\/[\w.-]+$/.test(repo))
    throw new Error('Usage: npm run deliver -- --pr NUMBER [--merge] [--repo owner/name]');
  const result = await deliver(
    { repo, pr, merge },
    {
      now: Date.now,
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      log: console.log,
      pull: async (r, n) =>
        JSON.parse(
          gh([
            'pr',
            'view',
            n,
            '--repo',
            r,
            '--json',
            'state,headRefOid,mergeCommit,statusCheckRollup,url',
          ]),
        ),
      runs: async (r, sha) =>
        JSON.parse(gh(['api', `repos/${r}/actions/runs?head_sha=${sha}&per_page=100`]))
          .workflow_runs,
      queueRuns: async (r) =>
        JSON.parse(gh(['api', `repos/${r}/actions/runs?event=merge_group&per_page=100`]))
          .workflow_runs,
      enqueue: async (r, n, sha) => {
        gh(['pr', 'merge', n, '--repo', r, '--auto', '--match-head-commit', sha]);
      },
      diagnose: async (r, sha) => {
        const runs = JSON.parse(
          gh(['api', `repos/${r}/actions/runs?head_sha=${sha}&per_page=100`]),
        ).workflow_runs;
        for (const run of runs.filter(
          (r) => r.status === 'completed' && r.conclusion !== 'success',
        )) {
          console.error(`${run.name}: ${run.html_url}`);
          try {
            console.error(
              gh(['run', 'view', String(run.id), '--repo', r, '--log-failed']).slice(-20000),
            );
          } catch {
            console.error('Логи недоступны; прочитайте run через GitHub connector.');
          }
        }
      },
    },
  );
  console.log('Готово: ' + result.sha + ' ' + result.url);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
