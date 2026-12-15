import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { parseScope, checkScope } from './change-scope.mjs';

const run = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...options });
try {
  const base = process.env.ZETFLIX_BASE || 'origin/main';
  const changed = run('git', ['diff', '--name-only', '-z', '--no-renames', base, '--'])
    .split('\0')
    .filter(Boolean);
  const untracked = run('git', ['ls-files', '--others', '--exclude-standard', '-z'])
    .split('\0')
    .filter(Boolean);
  const paths = [...new Set([...changed, ...untracked])];
  const bodyFile = process.argv[2];
  if (!bodyFile) throw new Error('Usage: npm run preflight -- /path/to/pr-body.md');
  const { readFileSync } = await import('node:fs');
  console.log(checkScope(paths, parseScope(readFileSync(bodyFile, 'utf8'))));
  const formattable = paths.filter(
    (p) => existsSync(p) && /\.(js|mjs|json|css|html|md|ya?ml)$/.test(p),
  );
  // Prettier honours project ignores (strict JSON sources and lockfiles).
  if (formattable.length)
    run(
      process.execPath,
      ['node_modules/prettier/bin/prettier.cjs', '--write', '--ignore-unknown', ...formattable],
      { stdio: 'inherit' },
    );
  run('git', ['diff', '--check'], { stdio: 'inherit' });
  run('npm', ['run', 'check'], { stdio: 'inherit' });
  run('npm', ['run', 'test:e2e'], { stdio: 'inherit' });
} catch (error) {
  console.error(error.message);
  console.error(
    'Не обходите сбой. При недоступном локальном браузере запустите обязательный GitHub Actions, прочитайте ошибки и дождитесь успеха актуального SHA.',
  );
  process.exitCode = 1;
}
