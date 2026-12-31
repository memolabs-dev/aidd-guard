import type { CriterionSource } from '../types.js';

import { isAnnotationLine, splitInline, type AnnotationLine } from './annotations.js';

/**
 * The AIDD task-document parser.
 *
 * It reads three carriers:
 *
 *   1. a bullet under the `## Done-when` heading of a `spec.md`;
 *   2. a row of a phase's `## Test Scope` table, except `Setup` and `Teardown`,
 *      which prepare a proof and prove nothing. A phase with no such row falls
 *      back to its `## Test acceptance criteria` table. Never both: the second
 *      one restates the first per task ("every Test Scope row passes");
 *   3. a `- [ ]` / `- [x]` checkbox anywhere, which is what plans carried before
 *      phases had tables.
 *
 * Everything else in the document is ignored on purpose. The template also
 * carries `## Hard constraints`, but a constraint is a bound on the solution,
 * not an outcome anyone can observe a test producing, and pretending otherwise
 * would fill the report with criteria no test can ever satisfy.
 *
 * Four things in the real corpus break a naive reader, and each one is handled
 * here rather than left to chance:
 *
 *   - **Multi-line HTML comments.** Every template ships an
 *     `<!-- AI INSTRUCTIONS ONLY ... -->` block whose body is a bulleted list.
 *     Read line by line, those bullets become criteria that nobody wrote.
 *   - **Fenced code.** A `mermaid` diagram or a shell snippet contains dashes
 *     and brackets that look exactly like bullets.
 *   - **Wrapped criteria.** Real criteria run past the line width and continue
 *     on the next, more-indented line. Cut at the newline, half of every long
 *     criterion disappears and the matching that follows is a lie.
 *   - **Unfilled placeholders.** A document generated from the template but
 *     never filled still carries `{verifiable boolean condition 1}`. That is a
 *     placeholder, never a criterion.
 */

export interface ParsedCriterion {
  source: CriterionSource;
  section: string;
  text: string;
  /** 1-based line of the criterion's first line. */
  line: number;
  /**
   * 1-based line of its last line. Equal to `line` unless the criterion wrapped.
   *
   * Carried because an annotation has to be written *after* the whole
   * criterion: inserting it between a criterion's first and second line reads
   * as if it belonged to something else.
   */
  endLine: number;
  /** Column of `endLine` where an annotation is written: the end of the text. */
  insertAt: number;
  /** `null` when the document does not say whether this is done. */
  claimed: boolean | null;
  /** Annotations that belong to this criterion, inline or on their own line. */
  attached: AnnotationLine[];
}

export interface ParseWarning {
  code: string;
  message: string;
  line: number;
}

export interface ParsedDocument {
  /** Path relative to cwd, POSIX separators. */
  file: string;
  criteria: ParsedCriterion[];
  warnings: ParseWarning[];
}

// `(?!\s)` after `\s+` keeps the run of spaces whole. Without it, a line that does not
// match is retried from every space, in quadratic time.
const HEADING = /^(#{1,6})\s+(?!\s)(.*)$/;
const FENCE = /^\s*(```|~~~)/;
const CHECKBOX = /^(\s*)[-*+]\s+\[([ xX])\]\s+(?!\s)(.*)$/;
const BULLET = /^(\s*)[-*+]\s+(?!\s|\[[ xX]\]\s)(.*)$/;
const ONE_LINE_COMMENT = /^\s*<!--[\s\S]*?-->\s*$/;
/** Markdown ends a comment at the first `-->` and nowhere else, `--!>` included. */
const COMMENT_OPEN = '<!--';
const COMMENT_CLOSE = '-->';
/** A line that is nothing but an unfilled template placeholder. */
const PLACEHOLDER = /^[{<][^}>]*[}>]$/;

const TABLE_ROW = /^\s*\|/;
const TABLE_DELIMITER = /^\s*\|[\s:|-]+\|\s*$/;
/** A pipe that separates cells, as opposed to an escaped one inside a cell. */
const CELL_SEPARATOR = /(?<!\\)\|/g;
/** Statuses by which a phase says its work is finished. */
const DONE_STATUS = new Set(['done', 'implemented']);
/** Test Scope rows that prepare or clean up, and prove nothing. */
const NOT_A_BEHAVIOUR = /^(setup|teardown)\b/i;

/** A `{{slot}}` inside backticks is a criterion that talks about templates. */
function isUnfilled(cell: string): boolean {
  return PLACEHOLDER.test(cell) || cell.replace(/`[^`]*`/g, '').includes('{{');
}

interface Cell {
  text: string;
  /** Column just after the cell's last character. */
  end: number;
}

function cellsOf(raw: string): Cell[] {
  const pipes = [...raw.matchAll(CELL_SEPARATOR)].map((match) => match.index);
  return pipes.slice(0, -1).map((pipe, index) => {
    const content = raw.slice(pipe + 1, pipes[index + 1]);
    return { text: content.trim(), end: pipe + 1 + content.trimEnd().length };
  });
}

/** Which columns of a table hold the criterion, or `null` for any other table. */
interface TableShape {
  source: 'test-scope' | 'acceptance';
  /** Joined with an arrow. The annotation is read from, and written to, the last. */
  columns: number[];
  scenario: number;
}

function tableShape(section: string, header: readonly string[]): TableShape | null {
  const column = (name: string): number =>
    header.findIndex((cell) => cell.toLowerCase() === name.toLowerCase());

  if (/^test scope$/i.test(section)) {
    const columns = [column('Action'), column('Observable outcome')];
    return columns.includes(-1)
      ? null
      : { source: 'test-scope', columns, scenario: column('Scenario') };
  }
  if (/^test acceptance criteria$/i.test(section)) {
    const columns = [column('Acceptance criteria')];
    return columns.includes(-1) ? null : { source: 'acceptance', columns, scenario: -1 };
  }
  return null;
}

/** `status:` in the front matter, and the line the document body starts at. */
function frontMatter(lines: readonly string[]): { status: string | null; bodyStart: number } {
  if (lines[0]?.trim() !== '---') return { status: null, bodyStart: 0 };
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (end === -1) return { status: null, bodyStart: 0 };
  const status = lines
    .slice(1, end)
    .map((line) => /^status:\s*["']?([\w-]+)/.exec(line)?.[1])
    .find((value) => value !== undefined);
  return { status: status?.toLowerCase() ?? null, bodyStart: end + 1 };
}

/** `## Done-when`, and the spellings a human actually types for it. */
function isDoneWhenHeading(text: string): boolean {
  return /^done[-\s]?when\b/i.test(text.trim());
}

/**
 * True for a heading that closes the Done-when section. Any `##` does, and so
 * does any heading of the same or higher level.
 */
function closesSection(level: number, sectionLevel: number): boolean {
  return level <= sectionLevel;
}

function stripTrailing(text: string): string {
  return text.trimEnd();
}

export function parseDocument(content: string, file: string): ParsedDocument {
  const lines = content.split(/\r?\n/);
  const collected: ParsedCriterion[] = [];
  const warnings: ParseWarning[] = [];
  const { status, bodyStart } = frontMatter(lines);
  const phaseDone = status === null ? null : DONE_STATUS.has(status);

  let table: TableShape | null = null;
  let inFence = false;
  let inComment = false;
  let section = '';
  let doneWhenLevel: number | null = null;
  let current: ParsedCriterion | null = null;
  let currentIndent = 0;

  const close = (): void => {
    if (current === null) return;
    if (PLACEHOLDER.test(current.text.trim())) {
      warnings.push({
        code: 'W_PLACEHOLDER',
        message: 'Unfilled template placeholder, not counted as a criterion.',
        line: current.line,
      });
      current = null;
      return;
    }
    const { text, inline } = splitInline(current.text.trim());
    const { endLine } = current;
    current.text = text;
    current.attached.unshift(...inline.map((raw) => ({ text: raw, line: endLine })));
    if (current.text !== '') collected.push(current);
    current = null;
  };

  const readRow = (raw: string, line: number): void => {
    const cells = cellsOf(raw);
    if (TABLE_DELIMITER.test(lines[line] ?? '')) {
      table = tableShape(
        section,
        cells.map((cell) => cell.text),
      );
      return;
    }
    if (table === null || TABLE_DELIMITER.test(raw)) return;
    if (NOT_A_BEHAVIOUR.test(cells[table.scenario]?.text.replace(/[*_`]/g, '') ?? '')) return;

    const parts = table.columns.map((column) => cells[column]);
    const last = parts.at(-1);
    if (last === undefined) return;
    const text = parts.map((cell) => cell?.text ?? '').filter((part) => part !== '');
    if (text.some((part) => isUnfilled(part))) {
      warnings.push({
        code: 'W_PLACEHOLDER',
        message: 'Unfilled template placeholder, not counted as a criterion.',
        line,
      });
      return;
    }
    current = {
      source: table.source,
      section,
      text: text.join(' → '),
      line,
      endLine: line,
      insertAt: last.end,
      claimed: phaseDone,
      attached: [],
    };
    close();
  };

  for (let index = bodyStart; index < lines.length; index += 1) {
    const raw = lines[index] ?? '';
    const line = index + 1;

    // An HTML comment can open and close on the same line, or span many. The
    // annotation reader needs single-line comments, so only a block that stays
    // open past its own line suppresses what follows.
    if (inComment) {
      if (raw.includes(COMMENT_CLOSE)) inComment = false;
      continue;
    }
    if (raw.includes(COMMENT_OPEN) && !raw.includes(COMMENT_CLOSE)) {
      inComment = true;
      close();
      continue;
    }

    if (FENCE.test(raw)) {
      inFence = !inFence;
      close();
      continue;
    }
    if (inFence) continue;

    if (TABLE_ROW.test(raw)) {
      close();
      readRow(raw, line);
      continue;
    }
    table = null;

    const heading = HEADING.exec(raw);
    if (heading) {
      close();
      const level = (heading[1] ?? '').length;
      const text = stripTrailing(heading[2] ?? '').trim();
      if (doneWhenLevel !== null && closesSection(level, doneWhenLevel)) doneWhenLevel = null;
      if (isDoneWhenHeading(text)) doneWhenLevel = level;
      section = text;
      continue;
    }

    const checkbox = CHECKBOX.exec(raw);
    if (checkbox) {
      close();
      const box = (checkbox[2] ?? ' ').toLowerCase();
      current = {
        source: 'checkbox',
        section,
        text: stripTrailing(checkbox[3] ?? ''),
        line,
        endLine: line,
        insertAt: raw.trimEnd().length,
        claimed: box === 'x',
        attached: [],
      };
      currentIndent = (checkbox[1] ?? '').length;
      continue;
    }

    const bullet = BULLET.exec(raw);
    if (bullet && doneWhenLevel !== null) {
      close();
      current = {
        source: 'done-when',
        section,
        text: stripTrailing(bullet[2] ?? ''),
        line,
        endLine: line,
        insertAt: raw.trimEnd().length,
        claimed: null,
        attached: [],
      };
      currentIndent = (bullet[1] ?? '').length;
      continue;
    }

    if (current === null) continue;

    // Attached to the criterion above: an annotation comment, or the rest of a
    // criterion that ran past the line width. A comment is never text, ours or
    // not: a note left for a human would otherwise end up inside the criterion
    // and rotate its identifier.
    if (ONE_LINE_COMMENT.test(raw)) {
      if (isAnnotationLine(raw)) current.attached.push({ text: raw, line });
      continue;
    }

    if (raw.trim() === '') {
      // A blank line ends a criterion only when nothing is attached yet: an
      // annotation is routinely written after one.
      if (current.attached.length > 0) close();
      continue;
    }

    const indent = raw.length - raw.trimStart().length;
    if (bullet || indent <= currentIndent) {
      close();
      continue;
    }

    current.text = `${current.text} ${raw.trim()}`;
    current.endLine = line;
    current.insertAt = raw.trimEnd().length;
  }

  close();
  if (inFence) {
    warnings.push({
      code: 'W_UNCLOSED_FENCE',
      message: 'Unclosed code fence. Everything after it was ignored.',
      line: lines.length,
    });
  }

  const hasTestScope = collected.some((criterion) => criterion.source === 'test-scope');
  const criteria = collected.filter(
    (criterion) => !(hasTestScope && criterion.source === 'acceptance'),
  );

  return { file, criteria, warnings };
}
