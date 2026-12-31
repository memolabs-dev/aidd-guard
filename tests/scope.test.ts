import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { runCheck } from '../src/commands/check.js';
import { runLink } from '../src/commands/link.js';
import { EXIT_GATE, EXIT_OK } from '../src/errors.js';
import { renderTerminal } from '../src/report/terminal.js';

/** Looking at the work in progress rather than at every task ever written. */

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const linked = path.join(fixtures, 'linked');
const TASK = 'aidd_docs/tasks/2026_09/2026_09_11_export';
const NEW_TASK = 'aidd_docs/tasks/2026_12/2026_12_31_import';
const temporaries: string[] = [];

afterEach(async () => {
  await Promise.all(temporaries.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

const git = (cwd: string, ...args: string[]): void => {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.test'];
  execFileSync('git', [...identity, '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    stdio: 'pipe',
  });
};

/** The `linked` fixture, committed on `main`, with a branch checked out. */
async function repository(): Promise<string> {
  const cwd = await mkdtemp(path.join(tmpdir(), 'aidd-guard-scope-'));
  temporaries.push(cwd);
  await cp(linked, cwd, { recursive: true });
  git(cwd, 'init', '-q', '-b', 'main');
  git(cwd, 'config', 'core.hooksPath', '/dev/null');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', 'start');
  git(cwd, 'switch', '-q', '-c', 'work');
  return cwd;
}

async function addPhase(cwd: string, criterion: string): Promise<void> {
  await mkdir(path.join(cwd, NEW_TASK), { recursive: true });
  await writeFile(path.join(cwd, NEW_TASK, 'plan.md'), `# Import\n\n- [x] ${criterion}\n`);
}

async function renameTest(cwd: string): Promise<void> {
  const file = path.join(cwd, 'src/export.test.ts');
  const source = await readFile(file, 'utf8');
  await writeFile(file, source.replace('writes the export as JSON', 'writes it as JSON'));
}

describe('naming what to look at', () => {
  it('reads one document when given its path', async () => {
    const { report } = await runCheck({ cwd: linked, paths: [`${TASK}/plan.md`] });

    expect(report.input.documentCount).toBe(1);
    expect(new Set(report.results.map((result) => result.location.file))).toEqual(
      new Set([`${TASK}/plan.md`]),
    );
  });

  it('reads the documents of a folder when given the folder', async () => {
    const { report } = await runCheck({ cwd: linked, paths: [TASK] });
    expect(report.input.documentCount).toBe(2);
  });

  it('refuses a path that does not exist, or that is not a task document', async () => {
    await expect(runCheck({ cwd: linked, paths: [`${TASK}/nope.md`] })).rejects.toMatchObject({
      code: 'E_PATH',
    });
    await expect(runCheck({ cwd: linked, paths: ['src'] })).rejects.toMatchObject({
      code: 'E_PATH',
    });
  });
});

describe('--since', () => {
  it('leaves out the documents the branch did not touch', async () => {
    const cwd = await repository();
    await addPhase(cwd, 'The import refuses an empty file.');
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-q', '-m', 'phase');

    const { report, exitCode } = await runCheck({ cwd, since: 'main', failClaimed: true });

    expect(report.input.documentCount).toBe(1);
    expect(report.results.map((result) => result.text)).toEqual([
      'The import refuses an empty file.',
    ]);
    expect(exitCode).toBe(EXIT_GATE);
  });

  it('sees work that is not committed yet', async () => {
    const cwd = await repository();
    await addPhase(cwd, 'The import refuses an empty file.');
    const plan = path.join(cwd, TASK, 'plan.md');
    await writeFile(plan, `${await readFile(plan, 'utf8')}\n`);

    const { report } = await runCheck({ cwd, since: 'main' });
    expect(report.input.documentCount).toBe(2);
  });

  it('ignores what landed on the other branch meanwhile', async () => {
    const cwd = await repository();
    git(cwd, 'switch', '-q', 'main');
    await addPhase(cwd, 'Someone else wrote this.');
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-q', '-m', 'theirs');
    git(cwd, 'switch', '-q', 'work');

    const { report, exitCode } = await runCheck({ cwd, since: 'main', failClaimed: true });
    expect(report.input.documentCount).toBe(0);
    expect(report.results).toEqual([]);
    expect(exitCode).toBe(EXIT_OK);
  });

  it('still reports a link that a renamed test broke in an unchanged document', async () => {
    const cwd = await repository();
    await renameTest(cwd);

    const { report } = await runCheck({ cwd, since: 'main' });
    expect(report.input.documentCount).toBe(0);
    expect(report.results.map((result) => result.reason)).toEqual(['selector-unmatched']);
  });

  it('works on a task root outside the working directory', async () => {
    const cwd = await repository();
    await addPhase(cwd, 'The import refuses an empty file.');

    const { report } = await runCheck({
      cwd: path.join(cwd, 'src'),
      tasksPath: '../aidd_docs/tasks',
      since: 'main',
      runner: 'vitest',
    });
    expect(report.input.documentCount).toBe(1);
  });

  it('refuses a ref it cannot compare with, rather than reporting nothing to do', async () => {
    const cwd = await repository();
    await expect(runCheck({ cwd, since: 'nope' })).rejects.toMatchObject({ code: 'E_SINCE' });
    await expect(runCheck({ cwd, since: '--output=x' })).rejects.toMatchObject({ code: 'E_SINCE' });
  });

  it('limits a link session to the same documents', async () => {
    const cwd = await repository();
    await addPhase(cwd, 'The import refuses an empty file.');
    const seen: string[] = [];
    await runLink({
      cwd,
      since: 'main',
      ask: ({ criterion }) => {
        seen.push(criterion.file);
        return Promise.resolve({ kind: 'skip' });
      },
    });
    expect(seen).toEqual([`${NEW_TASK}/plan.md`]);
  });
});

describe('a long report', () => {
  it('lists twenty criteria, says how many it left out, and lists all with --verbose', async () => {
    const cwd = await repository();
    await addPhase(
      cwd,
      Array.from({ length: 30 }, (_, index) => `Zebra number ${index} sleeps.`).join('\n- [x] '),
    );
    const { report } = await runCheck({ cwd });
    const short = renderTerminal(report, { verbose: false, colour: false });
    const full = renderTerminal(report, { verbose: true, colour: false });

    // The latest task is listed before the older one.
    expect(short.match(/Zebra number/g)).toHaveLength(20);
    expect(short).toMatch(/… and \d+ more in 3 documents/);
    expect(short).toContain('37 criteria');
    expect(full.match(/Zebra number/g)).toHaveLength(30);
    expect(full).not.toContain('more in');
  });
});
