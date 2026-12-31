import { splitInline } from '../aidd/annotations.js';
import { AiddGuardError } from '../errors.js';

/**
 * Writing annotations back into a task document.
 *
 * A pure string function on purpose. Editing someone's documents is the one
 * thing this tool does that is not read-only, so the transformation has to be
 * inspectable in a test without touching a disk.
 *
 * The edit is deliberately minimal: a few characters at the end of the
 * criterion, inside its table cell or its bullet. No line is added and nothing
 * else on the page moves, which is what keeps the document valid against the
 * framework's own templates.
 */

export interface LinkEdit {
  /** 1-based line the annotation goes on: the criterion's last line. */
  line: number;
  /** Column it goes at: the end of the criterion's text. */
  insertAt: number;
  annotation: string;
}

/** Double-quoted, with pipes escaped so that a table cell stays one cell. */
function quote(value: string): string {
  return JSON.stringify(value).replaceAll('|', '\\|');
}

export function testAnnotation(selector: string): string {
  return `(test: ${quote(selector)})`;
}

export function evidenceAnnotation(path: string): string {
  return `(evidence: ${quote(path)})`;
}

export function nonTestableAnnotation(reason: string): string {
  return `(non-testable: ${quote(reason)})`;
}

const COMMENT_ANNOTATION = /^\s*<!--\s*aidd-guard:/;

/**
 * Applies edits to one document source.
 *
 * One edit per line at most, so none of them can shift another.
 */
export function applyEdits(source: string, edits: readonly LinkEdit[], file: string): string {
  if (edits.length === 0) return source;

  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.replace(/\r\n/g, '\n').split('\n');

  const edited = new Set<number>();

  for (const edit of edits) {
    if (edited.has(edit.line)) {
      throw new AiddGuardError('E_LINK_CONFLICT', 'Two annotations for the same criterion.', {
        file,
        line: edit.line,
      });
    }
    edited.add(edit.line);

    const index = edit.line - 1;
    const anchor = lines[index];
    const before = anchor?.slice(0, edit.insertAt) ?? '';
    if (anchor === undefined || before.length < edit.insertAt || !/\S$/.test(before)) {
      // The file changed under us between the read and the write. Refusing is
      // the only safe answer: a blind insert would land in another criterion.
      throw new AiddGuardError(
        'E_LINK_CONFLICT',
        'Expected the end of a criterion here. The document changed since it was read.',
        { file, line: edit.line },
      );
    }

    const next = lines[index + 1];
    if (
      splitInline(before).inline.length > 0 ||
      (next !== undefined && COMMENT_ANNOTATION.test(next))
    ) {
      throw new AiddGuardError(
        'E_LINK_CONFLICT',
        'This criterion already carries an annotation. Nothing is ever overwritten.',
        { file, line: edit.line },
      );
    }

    lines[index] = `${before} ${edit.annotation}${anchor.slice(edit.insertAt)}`;
  }

  return lines.join(newline);
}
