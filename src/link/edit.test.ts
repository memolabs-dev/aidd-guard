import { describe, expect, it } from 'vitest';

import { applyEdits, evidenceAnnotation, nonTestableAnnotation, testAnnotation } from './edit.js';

describe('the annotation it writes', () => {
  it('quotes and escapes the selector', () => {
    expect(testAnnotation('says "no"')).toBe('(test: "says \\"no\\"")');
  });

  it('escapes a pipe, so a table cell stays one cell', () => {
    expect(testAnnotation('a | b')).toBe('(test: "a \\| b")');
  });

  it('writes an evidence path and a non-testable reason', () => {
    expect(evidenceAnnotation('docs/panel.md')).toBe('(evidence: "docs/panel.md")');
    expect(nonTestableAnnotation('needs a human')).toBe('(non-testable: "needs a human")');
  });
});

describe('applying edits', () => {
  const source = ['## Done-when', '', '- First.', '- Second.', ''].join('\n');

  it('writes at the end of the criterion and moves nothing else', () => {
    const updated = applyEdits(
      source,
      [
        { line: 3, insertAt: 8, annotation: '(test: "one")' },
        { line: 4, insertAt: 9, annotation: '(test: "two")' },
      ],
      'spec.md',
    );

    expect(updated.split('\n')).toEqual([
      '## Done-when',
      '',
      '- First. (test: "one")',
      '- Second. (test: "two")',
      '',
    ]);
  });

  it('writes inside the cell of a table row', () => {
    const updated = applyEdits(
      '| Edge case | empty file | exits 2 | cli |',
      [{ line: 1, insertAt: 34, annotation: '(test: "x")' }],
      'phase-1.md',
    );

    expect(updated).toBe('| Edge case | empty file | exits 2 (test: "x") | cli |');
  });

  it('writes after the last line of a criterion that wrapped', () => {
    const updated = applyEdits(
      ['- [ ] A criterion that runs', '      onto a second line.', ''].join('\n'),
      [{ line: 2, insertAt: 25, annotation: '(test: "x")' }],
      'plan.md',
    );

    expect(updated.split('\n')[1]).toBe('      onto a second line. (test: "x")');
  });

  it('preserves CRLF line endings', () => {
    const updated = applyEdits(
      '- One.\r\n- Two.\r\n',
      [{ line: 1, insertAt: 6, annotation: '(test: "x")' }],
      'spec.md',
    );

    expect(updated).toBe('- One. (test: "x")\r\n- Two.\r\n');
  });

  it('changes nothing when there is nothing to do', () => {
    expect(applyEdits(source, [], 'spec.md')).toBe(source);
  });
});

describe('refusals', () => {
  const edit = (line: number, insertAt: number) => ({ line, insertAt, annotation: '(test: "a")' });

  it('refuses to annotate the same criterion twice in one run', () => {
    expect(() => applyEdits('- One.', [edit(1, 6), edit(1, 6)], 'spec.md')).toThrowError(
      /Two annotations for the same criterion/,
    );
  });

  it('refuses when the text ends elsewhere, because the file moved under us', () => {
    expect(() => applyEdits('- One.\n\n- Two.', [edit(2, 6)], 'spec.md')).toThrowError(
      /changed since it was read/,
    );
  });

  it('never overwrites an annotation that is already there', () => {
    for (const source of [
      '- One. (test: "existing")',
      '- One.\n  <!-- aidd-guard:test="existing" -->',
    ]) {
      const end = source.split('\n')[0]?.length ?? 0;
      expect(() => applyEdits(source, [edit(1, end)], 'spec.md')).toThrowError(
        /already carries an annotation/,
      );
    }
  });
});
