import type { MatchReason, Verdict } from './types.js';

/**
 * Reason to verdict, and the gates.
 *
 * One table, tested exhaustively. `skip` means someone decided no test applies
 * and said what stands in for it: a skipped test is never a skipped criterion,
 * it is a failure with a name.
 */

const VERDICTS: Record<MatchReason, Verdict> = {
  'non-testable': 'skip',
  evidence: 'skip',
  selector: 'referenced',
  heuristic: 'referenced',
  'evidence-missing': 'fail',
  'heuristic-weak': 'uncertain',
  'selector-unmatched': 'fail',
  'selector-ambiguous': 'fail',
  'matched-test-skipped': 'fail',
  'low-similarity': 'fail',
  'no-candidate': 'fail',
  'missing-selector': 'fail',
};

export const ALL_REASONS = Object.keys(VERDICTS) as MatchReason[];

export function decideVerdict(reason: MatchReason): Verdict {
  return VERDICTS[reason];
}

export interface CriterionOutcome {
  verdict: Verdict;
  reason: MatchReason;
  /** The document says this is done. `null` when it does not say. */
  claimed: boolean | null;
  /** A selector whose test shares no significant word with the criterion. */
  unrelated: boolean;
}

export interface Summary {
  total: number;
  referenced: number;
  uncertain: number;
  fail: number;
  skip: number;
  /**
   * Percentage of checkable criteria that name a test, one decimal.
   *
   * The denominator excludes `skip`, because a criterion declared non-testable
   * with a reason is a decision that was made, not a gap. A repository with no
   * checkable criterion at all reads 100: there is nothing left to cover.
   */
  referencedPct: number;
  /** Splits the asserted from the guessed. A reference someone wrote and one
   *  found by similarity are not worth the same thing. */
  referencedBySelector: number;
  referencedByHeuristic: number;
  /**
   * References someone wrote whose test shares no significant word with the
   * criterion. Not a verdict: two languages do that too. A place to look first.
   */
  referencedUnrelated: number;
  /** Criteria proven by a file other than a test. */
  evidenced: number;
  /** Criteria the documents say are done. */
  claimed: number;
  /**
   * Criteria said to be done with nothing behind them.
   *
   * This is the number aidd-guard exists to print. The framework's own rule
   * for its autonomous loop is "never set status: implemented until the
   * success condition genuinely passes". That is an instruction, addressed to a
   * model, checked by nobody. A claim with no test is where that instruction was not
   * followed, and it is countable.
   */
  claimedUnlinked: number;
  failNoCandidate: number;
  failLowSimilarity: number;
  failSelectorUnmatched: number;
  failSelectorAmbiguous: number;
  failSkippedTest: number;
  failMissingSelector: number;
  failEvidenceMissing: number;
}

export function summarize(outcomes: readonly CriterionOutcome[]): Summary {
  const summary: Summary = {
    total: outcomes.length,
    referenced: 0,
    uncertain: 0,
    fail: 0,
    skip: 0,
    referencedPct: 0,
    referencedBySelector: 0,
    referencedByHeuristic: 0,
    referencedUnrelated: 0,
    evidenced: 0,
    claimed: 0,
    claimedUnlinked: 0,
    failNoCandidate: 0,
    failLowSimilarity: 0,
    failSelectorUnmatched: 0,
    failSelectorAmbiguous: 0,
    failSkippedTest: 0,
    failMissingSelector: 0,
    failEvidenceMissing: 0,
  };

  for (const outcome of outcomes) {
    summary[outcome.verdict] += 1;

    if (outcome.unrelated) summary.referencedUnrelated += 1;

    if (outcome.claimed === true) {
      summary.claimed += 1;
      // A `skip` is an explicit, reasoned decision, so a claim backed by one is
      // not an empty claim.
      if (outcome.verdict !== 'referenced' && outcome.verdict !== 'skip') {
        summary.claimedUnlinked += 1;
      }
    }

    switch (outcome.reason) {
      case 'selector':
        summary.referencedBySelector += 1;
        break;
      case 'heuristic':
        summary.referencedByHeuristic += 1;
        break;
      case 'no-candidate':
        summary.failNoCandidate += 1;
        break;
      case 'low-similarity':
        summary.failLowSimilarity += 1;
        break;
      case 'selector-unmatched':
        summary.failSelectorUnmatched += 1;
        break;
      case 'selector-ambiguous':
        summary.failSelectorAmbiguous += 1;
        break;
      case 'matched-test-skipped':
        summary.failSkippedTest += 1;
        break;
      case 'missing-selector':
        summary.failMissingSelector += 1;
        break;
      case 'evidence':
        summary.evidenced += 1;
        break;
      case 'evidence-missing':
        summary.failEvidenceMissing += 1;
        break;
      case 'heuristic-weak':
      case 'non-testable':
        break;
    }
  }

  const checkable = summary.total - summary.skip;
  summary.referencedPct =
    checkable === 0 ? 100 : Math.round((1000 * summary.referenced) / checkable) / 10;

  return summary;
}

export interface Gates {
  /** Verdicts that must not appear. Empty means no gate. */
  failOn: Verdict[];
  /** Minimum number of `referenced`. `null` means no gate. */
  minReferenced: number | null;
  /** Minimum percentage of checkable criteria that name a test. */
  minReferencedPct: number | null;
  /** Fail when a criterion said to be done names no test and no evidence. */
  failClaimed: boolean;
}

export interface GateResult {
  passed: boolean;
  violations: string[];
}

/** Every gate applies, and every violation is reported. */
export function evaluateGates(summary: Summary, gates: Gates): GateResult {
  const violations: string[] = [];

  for (const verdict of gates.failOn) {
    const count = summary[verdict];
    if (count > 0) {
      violations.push(`${count} criteria with verdict '${verdict}', forbidden by --fail-on`);
    }
  }

  if (gates.minReferenced !== null && summary.referenced < gates.minReferenced) {
    violations.push(
      `${summary.referenced} referenced, ` +
        `--min-referenced requires at least ${gates.minReferenced}`,
    );
  }

  if (gates.minReferencedPct !== null && summary.referencedPct < gates.minReferencedPct) {
    violations.push(
      `${summary.referencedPct}% of checkable criteria name a test, ` +
        `--min-referenced-pct requires at least ${gates.minReferencedPct}%`,
    );
  }

  if (gates.failClaimed && summary.claimedUnlinked > 0) {
    const many = summary.claimedUnlinked > 1;
    violations.push(
      `${summary.claimedUnlinked} ${many ? 'criteria' : 'criterion'} marked done ` +
        `${many ? 'name' : 'names'} no test and no evidence, forbidden by --fail-claimed`,
    );
  }

  return { passed: violations.length === 0, violations };
}
