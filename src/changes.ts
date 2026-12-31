import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { AiddGuardError } from './errors.js';

/**
 * What changed since a git ref: the only place that calls git.
 *
 * The comparison starts at the merge base, so a branch answers for its own work
 * and never for what landed on the other side meanwhile. Staged, unstaged and
 * untracked files count: the question is asked before the commit as often as
 * after it.
 */

const run = promisify(execFile);

async function git(cwd: string, args: readonly string[]): Promise<string> {
  const { stdout } = await run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

/** Files under `folder` changed since `ref`, relative to it, POSIX separators. */
export async function changedSince(folder: string, ref: string): Promise<Set<string>> {
  let base: string;
  try {
    const commit = await git(folder, [
      'rev-parse',
      '--verify',
      '--quiet',
      '--end-of-options',
      `${ref}^{commit}`,
    ]);
    base = (await git(folder, ['merge-base', commit.trim(), 'HEAD'])).trim();
  } catch {
    throw new AiddGuardError(
      'E_SINCE',
      `--since cannot compare with ${JSON.stringify(ref)}: not a git repository, an unknown ref, ` +
        'or a shallow clone. On GitHub Actions, check out with fetch-depth: 0.',
    );
  }

  const [tracked, untracked] = await Promise.all([
    git(folder, ['diff', '--name-only', '--relative', '--no-ext-diff', '-z', base, '--', '.']),
    git(folder, ['ls-files', '--others', '--exclude-standard', '-z', '--', '.']),
  ]);

  return new Set(`${tracked}${untracked}`.split('\0').filter((file) => file !== ''));
}
