import { type ErrorCode } from '../errors.js';
import type { Annotation } from '../types.js';

/**
 * aidd-guard annotations.
 *
 * Written at the end of the criterion, inside its table cell or its bullet. They
 * are an aidd-guard convention and NEVER AIDD syntax:
 *
 *   | Happy path | submit a valid email | a confirmation (test: "creates a user") | api |
 *   | Edge case  | resize the panel | nothing overlaps (evidence: "docs/panel.png") | browser |
 *   - The legal sign-off is recorded. (non-testable: "Requires a lawyer")
 *
 * In the text on purpose. The framework's plan validator refuses any HTML
 * comment, any unknown heading and any changed table header, so the end of a
 * cell is the one place a link survives.
 *
 * The HTML comment aidd-guard 0.1 wrote under a criterion is still read:
 *
 *     <!-- aidd-guard:test="creates a user with a valid email" -->
 *
 * The grammar is deliberately rigid. A typo that makes a selector invisible is
 * the worst possible outcome, so anything unrecognized is an error rather than
 * silence.
 */

export interface AnnotationError {
  code: ErrorCode;
  message: string;
  line: number;
}

export interface AnnotationLine {
  text: string;
  line: number;
}

export interface AnnotationParseResult {
  annotation: Annotation | null;
  errors: AnnotationError[];
}

/** Any HTML comment on a line of its own. */
const HTML_COMMENT = /^\s*<!--([\s\S]*?)-->\s*$/;
/** Our namespace inside such a comment. */
const PREFIX = /^\s*aidd-guard:\s*/;
/** `test="..."`, double quotes only, `\"` supported. */
const TEST_DIRECTIVE = /^test\s*=\s*"((?:[^"\\]|\\.)*)"$/;
/** `non-testable reason="..."`, in that order. */
const NON_TESTABLE_DIRECTIVE = /^non-testable\s+reason\s*=\s*"((?:[^"\\]|\\.)*)"$/;
/** Leading verb, used to tell an unknown directive from a malformed one. */
const VERB = /^([a-z][a-z0-9-]*)/;

const KNOWN_VERBS = new Set(['test', 'non-testable']);

/** `(test: "...")` closing a criterion. */
const INLINE = /\((test|evidence|non-testable):\s*"((?:[^"\\]|\\.)*)"\)$/;
/** One of ours, misspelled or misplaced. Prose like "(test of line 3)" is not. */
const INLINE_LOOSE = /\((?:test|evidence|non-testable)\s*:/;

/**
 * Takes the annotations off the end of a criterion. What is left is the text
 * its id is derived from, so linking a criterion never changes its id.
 */
export function splitInline(text: string): { text: string; inline: string[] } {
  const inline: string[] = [];
  let rest = text.trimEnd();
  for (let match = INLINE.exec(rest); match; match = INLINE.exec(rest)) {
    inline.unshift(match[0]);
    rest = rest.slice(0, match.index).trimEnd();
  }
  // Attached rather than dropped, so that `parseAnnotations` reports it.
  const loose = INLINE_LOOSE.exec(rest);
  if (loose) inline.push(rest.slice(loose.index));
  return { text: rest, inline };
}

/** True when a line carries our namespace, whatever its content. */
export function isAnnotationLine(text: string): boolean {
  const comment = HTML_COMMENT.exec(text);
  return comment !== null && PREFIX.test(comment[1] ?? '');
}

function unescape(raw: string): string {
  return raw.replace(/\\(.)/g, '$1');
}

/**
 * Parses the annotations attached to one criterion.
 *
 * `lines` holds what sits between this criterion and the next one. Unlike a
 * heading-based format, there is no body to close the block: a criterion owns
 * its continuation lines and its comments, and nothing else. Every directive
 * found there belongs to it.
 */
export function parseAnnotations(lines: readonly AnnotationLine[]): AnnotationParseResult {
  const errors: AnnotationError[] = [];
  const found: Annotation[] = [];

  for (const { text, line } of lines) {
    if (INLINE_LOOSE.test(text) && !HTML_COMMENT.test(text)) {
      const annotation = parseInline(text, line, errors);
      if (annotation) found.push(annotation);
      continue;
    }

    const comment = HTML_COMMENT.exec(text);
    if (!comment) continue;

    const inner = comment[1] ?? '';
    if (!PREFIX.test(inner)) continue; // Foreign HTML comment: not ours.

    const directive = inner.replace(PREFIX, '').trim();
    const annotation = parseDirective(directive, line, errors);
    if (annotation) found.push(annotation);
  }

  return { annotation: reconcile(found, errors), errors };
}

function parseInline(text: string, line: number, errors: AnnotationError[]): Annotation | null {
  const match = INLINE.exec(text);
  if (!match || match.index !== 0) {
    errors.push({
      code: 'E_ANNOTATION_SYNTAX',
      message:
        'Malformed annotation. Expected (test: "title"), (evidence: "path") or ' +
        '(non-testable: "why"), with double quotes, at the very end of the criterion.',
      line,
    });
    return null;
  }

  const value = unescape(match[2] ?? '').trim();
  if (value === '') {
    errors.push({
      code: match[1] === 'non-testable' ? 'E_ANNOTATION_EMPTY_REASON' : 'E_ANNOTATION_SYNTAX',
      message: `Empty ${match[1]} annotation. Say what it points at, or remove it.`,
      line,
    });
    return null;
  }

  if (match[1] === 'test') return { kind: 'test', selector: value, line };
  if (match[1] === 'evidence') return { kind: 'evidence', path: value, line };
  return { kind: 'non-testable', reason: value, line };
}

function parseDirective(
  directive: string,
  line: number,
  errors: AnnotationError[],
): Annotation | null {
  const verb = VERB.exec(directive)?.[1];

  if (verb === undefined || !KNOWN_VERBS.has(verb)) {
    errors.push({
      code: 'E_ANNOTATION_UNKNOWN',
      message: `Unknown aidd-guard directive ${JSON.stringify(
        verb ?? directive,
      )}. Known directives: test, non-testable.`,
      line,
    });
    return null;
  }

  if (verb === 'test') {
    const match = TEST_DIRECTIVE.exec(directive);
    if (!match) {
      errors.push({
        code: 'E_ANNOTATION_SYNTAX',
        message:
          'Malformed test directive. Expected <!-- aidd-guard:test="exact test title" --> ' +
          'with double quotes.',
        line,
      });
      return null;
    }
    const selector = unescape(match[1] ?? '').trim();
    if (selector === '') {
      errors.push({
        code: 'E_ANNOTATION_SYNTAX',
        message: 'Empty test selector. Give the exact test title, or remove the directive.',
        line,
      });
      return null;
    }
    return { kind: 'test', selector, line };
  }

  const match = NON_TESTABLE_DIRECTIVE.exec(directive);
  if (!match) {
    errors.push({
      code: 'E_ANNOTATION_SYNTAX',
      message:
        'Malformed non-testable directive. Expected ' +
        '<!-- aidd-guard:non-testable reason="why" --> with double quotes.',
      line,
    });
    return null;
  }
  const reason = unescape(match[1] ?? '').trim();
  if (reason === '') {
    errors.push({
      code: 'E_ANNOTATION_EMPTY_REASON',
      message:
        'non-testable requires a non-empty reason. The reason is what keeps a skipped ' +
        'criterion auditable.',
      line,
    });
    return null;
  }
  return { kind: 'non-testable', reason, line };
}

/** At most one directive per criterion, and the two kinds are exclusive. */
function reconcile(found: readonly Annotation[], errors: AnnotationError[]): Annotation | null {
  const first = found[0];
  if (first === undefined) return null;

  for (const extra of found.slice(1)) {
    if (extra.kind === first.kind) {
      errors.push({
        code: 'E_ANNOTATION_DUPLICATE',
        message: `Duplicate ${extra.kind} annotation on the same criterion.`,
        line: extra.line,
      });
    } else {
      errors.push({
        code: 'E_ANNOTATION_CONFLICT',
        message:
          `${first.kind} and ${extra.kind} are mutually exclusive. ` +
          'A criterion names one test, one evidence file, or one reason.',
        line: extra.line,
      });
    }
  }

  // Any error on a criterion is a configuration error and stops the run, so
  // returning the first directive here only decides what a caller that ignores
  // errors would see.
  return first;
}
