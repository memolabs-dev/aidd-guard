import type { MatchReason } from '../types.js';

import type { CriterionResult, Report } from './types.js';

/**
 * The terminal report.
 *
 * Two rules decide everything printed here:
 *
 *  - **the asserted and the guessed never share a number.** A reference someone
 *    wrote is a fact; one found by word overlap is a guess that happened to be
 *    good. They are counted apart, always;
 *  - **a criterion marked done that names no test is printed first.** Everything else in this
 *    report is a gap; that one is a contradiction, and it is the reason the
 *    tool exists.
 *
 * The list stops at `LIMIT`: a first run on an old repository finds hundreds of
 * gaps, and a report nobody scrolls through reports nothing. What is left out is
 * counted, and the summary always covers everything.
 *
 * No colour when the stream is not a TTY, and no spinner ever: the output is
 * read in CI logs far more often than by a human.
 */

/** Criteria listed without `--verbose`. */
const LIMIT = 20;

const GLYPH: Record<string, string> = {
  referenced: '+',
  uncertain: '?',
  fail: '-',
  skip: '.',
};

const EXPLANATION: Record<MatchReason, string> = {
  selector: 'names this test',
  heuristic: 'matched by similarity',
  'heuristic-weak': 'weak similarity, confirm or link it',
  'selector-unmatched': 'selector names a test that does not exist',
  'selector-ambiguous': 'selector matches more than one test',
  'matched-test-skipped': 'the only matching test is skipped',
  'low-similarity': 'no test close enough',
  'no-candidate': 'no test shares a significant word',
  'missing-selector': 'no selector, and --require-selector is on',
  evidence: 'proven by a file, not by a test',
  'evidence-missing': 'names an evidence file that does not exist',
  'non-testable': 'declared non-testable',
};

export interface TerminalOptions {
  /** `--verbose`: list every criterion, however many, not only the ones that need an action. */
  verbose: boolean;
  colour: boolean;
}

function paint(text: string, code: number, colour: boolean): string {
  return colour ? `[${code}m${text}[0m` : text;
}

function truncate(text: string, width: number): string {
  return text.length <= width ? text : `${text.slice(0, width - 1)}…`;
}

function line(result: CriterionResult, options: TerminalOptions): string {
  const glyph = GLYPH[result.verdict] ?? '?';
  const colour =
    result.verdict === 'referenced'
      ? 32
      : result.verdict === 'fail'
        ? 31
        : result.verdict === 'uncertain'
          ? 33
          : 90;
  const claim = result.claimed === true ? paint(' [done]', 35, options.colour) : '';
  const where = `${result.location.file}:${result.location.line}`;
  const why =
    EXPLANATION[result.reason] + (result.unrelated ? ', with no word in common, check it' : '');
  const evidence =
    // The closest of the tests that are not close is noise, not a lead.
    result.match.test && result.reason !== 'non-testable' && result.reason !== 'low-similarity'
      ? `\n      ${paint('→', 90, options.colour)} ${truncate(result.match.test.fullName, 68)}` +
        ` (${result.match.score})`
      : '';

  return (
    `  ${paint(glyph, colour, options.colour)} ${truncate(result.text, 72)}${claim}\n` +
    `      ${paint(where, 90, options.colour)} · ${paint(why, 90, options.colour)}${evidence}`
  );
}

export function renderTerminal(report: Report, options: TerminalOptions): string {
  const { summary, input } = report;
  const out: string[] = [];

  const scope = input.paths.length > 0 ? input.paths.join(' ') : input.tasksRoot;
  const since = input.since === null ? '' : ` changed since ${input.since}`;
  out.push(
    `aidd-guard ${report.tool.version} · ${scope} · ` +
      `${input.documentCount} ${input.documentCount === 1 ? 'document' : 'documents'}${since} · ${input.testTitleCount} test titles (${input.runner})`,
  );
  out.push('');

  if (summary.claimedUnlinked > 0) {
    const many = summary.claimedUnlinked > 1;
    out.push(
      paint(
        `${summary.claimedUnlinked} ${many ? 'criteria' : 'criterion'} marked done ` +
          `${many ? 'name' : 'names'} no test and no evidence.`,
        options.colour ? 35 : 0,
        options.colour,
      ),
    );
    out.push('');
  }

  const shown = report.results.filter(
    (result) =>
      options.verbose ||
      result.unrelated ||
      (result.verdict !== 'referenced' && result.verdict !== 'skip'),
  );

  // Done with nothing behind it is the first thing anyone should read, and the
  // latest task before the older ones: task folders start with their date.
  const ordered = [...shown].sort((left, right) => {
    const leftClaim = left.claimed === true && left.verdict !== 'referenced' ? 0 : 1;
    const rightClaim = right.claimed === true && right.verdict !== 'referenced' ? 0 : 1;
    if (leftClaim !== rightClaim) return leftClaim - rightClaim;
    if (left.task === right.task) return 0;
    return left.task < right.task ? 1 : -1;
  });

  const listed = options.verbose ? ordered : ordered.slice(0, LIMIT);
  for (const result of listed) out.push(line(result, options));
  if (listed.length < ordered.length) {
    const rest = ordered.slice(LIMIT);
    const documents = new Set(rest.map((result) => result.location.file)).size;
    out.push(
      '',
      `  … and ${rest.length} more in ${documents} ${documents > 1 ? 'documents' : 'document'}. ` +
        'Name a document or a folder, use --since <ref>, or --verbose to list them all.',
    );
  }
  if (ordered.length > 0) out.push('');

  const references =
    `${summary.referenced} name a test (${summary.referencedBySelector} by selector, ` +
    `${summary.referencedByHeuristic} by similarity)`;
  out.push(
    `${summary.total} ${summary.total === 1 ? 'criterion' : 'criteria'}: ${references}, ${summary.uncertain} uncertain, ` +
      `${summary.fail} fail, ${summary.skip} skip · ${summary.referencedPct}% referenced`,
  );

  if (summary.claimed > 0) {
    out.push(
      `${summary.claimed} marked done, of which ${summary.claimedUnlinked} ` +
        'with no test and no evidence.',
    );
  }
  if (summary.referenced > 0) {
    out.push('Referenced is not verified: read the test to know what it proves.');
  }

  if (report.gates.violations.length > 0) {
    out.push('');
    for (const violation of report.gates.violations) {
      out.push(paint(`gate: ${violation}`, 31, options.colour));
    }
  }

  return `${out.join('\n')}\n`;
}
