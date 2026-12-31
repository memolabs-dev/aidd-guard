import { describe, expect, it } from 'vitest';

import type { MatchReason } from './types.js';
import {
  ALL_REASONS,
  decideVerdict,
  evaluateGates,
  summarize,
  type CriterionOutcome,
} from './verdict.js';

const outcome = (
  reason: MatchReason,
  claimed: boolean | null = null,
  unrelated = false,
): CriterionOutcome => ({
  reason,
  verdict: decideVerdict(reason),
  claimed,
  unrelated,
});

describe('the verdict table', () => {
  it('decides every reason', () => {
    for (const reason of ALL_REASONS) {
      expect(decideVerdict(reason)).toMatch(/^(referenced|uncertain|fail|skip)$/);
    }
  });

  it('calls referenced only what a selector or a strong similarity earned', () => {
    const referenced = ALL_REASONS.filter((reason) => decideVerdict(reason) === 'referenced');
    expect(referenced.sort()).toEqual(['heuristic', 'selector']);
  });

  it('never reads a skipped test as a reference', () => {
    expect(decideVerdict('matched-test-skipped')).toBe('fail');
  });

  it('skips only what names evidence or a reason instead of a test', () => {
    const skipping = ALL_REASONS.filter((reason) => decideVerdict(reason) === 'skip');
    expect(skipping.sort()).toEqual(['evidence', 'non-testable']);
  });
});

describe('the summary', () => {
  it('splits a reference someone wrote from one found by similarity', () => {
    const summary = summarize([outcome('selector'), outcome('heuristic'), outcome('selector')]);

    expect(summary.referenced).toBe(3);
    expect(summary.referencedBySelector).toBe(2);
    expect(summary.referencedByHeuristic).toBe(1);
  });

  it('excludes declared non-testable criteria from the percentage', () => {
    const summary = summarize([outcome('selector'), outcome('non-testable')]);
    expect(summary.referencedPct).toBe(100);
  });

  it('reads a repository with nothing checkable as fully referenced', () => {
    expect(summarize([outcome('non-testable')]).referencedPct).toBe(100);
    expect(summarize([]).referencedPct).toBe(100);
  });

  it('counts work marked done with nothing behind it', () => {
    const summary = summarize([
      outcome('no-candidate', true),
      outcome('heuristic-weak', true),
      outcome('selector', true),
      outcome('no-candidate', false),
      outcome('no-candidate', null),
    ]);

    expect(summary.claimed).toBe(3);
    expect(summary.claimedUnlinked).toBe(2);
  });

  it('does not call a claim backed by a reason or a file empty', () => {
    const summary = summarize([outcome('non-testable', true), outcome('evidence', true)]);

    expect(summary.claimed).toBe(2);
    expect(summary.evidenced).toBe(1);
    expect(summary.claimedUnlinked).toBe(0);
  });
});

describe('a reference is not a proof', () => {
  it('counts apart a link whose two ends share no word, without failing it', () => {
    const summary = summarize([outcome('selector', true, true), outcome('selector', true)]);

    expect(summary.referencedUnrelated).toBe(1);
    expect(summary.referenced).toBe(2);
    expect(summary.claimedUnlinked).toBe(0);
  });
});

describe('the gates', () => {
  const base = { failOn: [], minReferenced: null, minReferencedPct: null, failClaimed: false };

  it('passes when nothing is asked', () => {
    expect(evaluateGates(summarize([outcome('no-candidate')]), base).passed).toBe(true);
  });

  it('reports every violation, not the first', () => {
    const summary = summarize([outcome('no-candidate'), outcome('heuristic-weak')]);
    const result = evaluateGates(summary, {
      ...base,
      failOn: ['fail', 'uncertain'],
      minReferenced: 1,
    });

    expect(result.passed).toBe(false);
    expect(result.violations).toHaveLength(3);
  });

  it('fails work marked done with nothing behind it under --fail-claimed', () => {
    const summary = summarize([outcome('no-candidate', true)]);
    const result = evaluateGates(summary, { ...base, failClaimed: true });

    expect(result.passed).toBe(false);
    expect(result.violations[0]).toContain('1 criterion marked done names no test');
  });

  it('agrees in number when more than one claim is empty', () => {
    const summary = summarize([outcome('no-candidate', true), outcome('low-similarity', true)]);
    const result = evaluateGates(summary, { ...base, failClaimed: true });

    expect(result.violations[0]).toContain('2 criteria marked done name no test');
  });

  it('leaves --fail-claimed silent when every claim is proven', () => {
    const summary = summarize([outcome('selector', true)]);
    expect(evaluateGates(summary, { ...base, failClaimed: true }).passed).toBe(true);
  });

  it('measures the percentage against the whole repository', () => {
    const summary = summarize([outcome('selector'), outcome('no-candidate')]);
    const result = evaluateGates(summary, { ...base, minReferencedPct: 80 });

    expect(result.passed).toBe(false);
    expect(result.violations[0]).toContain('50%');
  });
});
