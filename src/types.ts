/** Types shared across modules. No logic here. */

/**
 * Where a criterion was written.
 *
 * A `done-when` line states an outcome a spec promised. A `test-scope` row is a
 * behaviour a phase has to prove, an `acceptance` row the criterion of one of
 * its tasks. A `checkbox` line is how plans carried criteria before phases had
 * tables.
 */
export type CriterionSource = 'done-when' | 'checkbox' | 'test-scope' | 'acceptance';

/**
 * An aidd-guard extension, never AIDD syntax: `(test: "title")` at the end of
 * the criterion, or the older HTML comment under it.
 */
export type Annotation =
  | { kind: 'test'; selector: string; line: number }
  | { kind: 'evidence'; path: string; line: number }
  | { kind: 'non-testable'; reason: string; line: number };

/** One line of a task document, turned into a checkable criterion. */
export interface Criterion {
  /** `ag_` plus 16 hex characters. See `criteria.ts` for the derivation. */
  id: string;
  /** Task folder, relative to the tasks root: `2026_09/2026_09_04_memory-check`. */
  task: string;
  source: CriterionSource;
  /**
   * The heading that owns the line: `Done-when` for a spec, the phase title
   * for a plan. Empty when the line sits under no heading.
   */
  section: string;
  /** The criterion itself, continuation lines joined, marker removed. */
  text: string;
  /** Path relative to cwd, POSIX separators. */
  file: string;
  /** 1-based line of the criterion's first line. */
  line: number;
  /** 1-based line of its last line, equal to `line` unless the criterion wrapped. */
  endLine: number;
  /** Column of `endLine` where an annotation is written: the end of the text. */
  insertAt: number;
  /**
   * `true` when the document says this is done: a ticked box, or a table row in
   * a phase whose status is `done` or `implemented`. `null` when the document
   * says nothing either way, as for a `done-when` line.
   *
   * It is a claim that the work is done. A claim with no test behind
   * it is the single most interesting thing this tool can report, so it is
   * carried all the way to the report rather than folded into the verdict.
   */
  claimed: boolean | null;
  annotation: Annotation | null;
}

/** Modifier observed on the test call (`it.skip.each`). */
export type TestModifier =
  'skip' | 'only' | 'todo' | 'each' | 'concurrent' | 'failing' | 'sequential';

export interface TestTitle {
  /** Path relative to cwd, POSIX separators. */
  file: string;
  /** 1-based line of the title. */
  line: number;
  /** `['formatDistance', 'rounds under 1 km to 10 m']` */
  path: string[];
  /** `path.join(' > ')` */
  fullName: string;
  /** Last segment of the path. */
  leaf: string;
  modifiers: TestModifier[];
  /** The title is a template (`%s`, `$name`, `${host}`), never expanded. */
  parameterized: boolean;
  /** Skipped directly, or inherited from a skipped suite. */
  skipped: boolean;
}

/**
 * `referenced`, never "pass" or "verified": a test is named and it exists. That
 * its assertions prove the criterion is a judgement this tool cannot make.
 */
export type Verdict = 'referenced' | 'uncertain' | 'fail' | 'skip';

/**
 * Why this verdict. Orthogonal to the verdict itself: three different `fail`
 * reasons call for three different user actions.
 */
export type MatchReason =
  /** Explicit selector, exactly one matching test. */
  | 'selector'
  /** Explicit selector pointing at a title that does not exist. */
  | 'selector-unmatched'
  /** Explicit selector matching more than one test. */
  | 'selector-ambiguous'
  /** Similarity at or above the pass threshold. */
  | 'heuristic'
  /** Similarity inside the uncertain band. */
  | 'heuristic-weak'
  /** A candidate exists but scores below the uncertain threshold. */
  | 'low-similarity'
  /** No significant word shared with any test title. */
  | 'no-candidate'
  /** The only matched test is skipped (`it.skip`, `xit`, `todo`). */
  | 'matched-test-skipped'
  /** `--require-selector` is on and this criterion has no selector. */
  | 'missing-selector'
  /** Proven by something other than a test, and that file exists. */
  | 'evidence'
  /** The evidence file does not exist in the repository. */
  | 'evidence-missing'
  /** Marked `non-testable` with a reason. */
  | 'non-testable';

export interface Candidate {
  fullName: string;
  /** Last segment of the path, the shortest selector that could name it. */
  leaf: string;
  /** True when another test shares this leaf, so only the full name is unique. */
  leafAmbiguous: boolean;
  file: string;
  line: number;
  /** Jaccard score, rounded to 4 decimals. */
  score: number;
  matchedOn: 'leaf' | 'fullName';
  sharedTerms: string[];
  skipped: boolean;
}

export interface MatchResult {
  reason: MatchReason;
  best: Candidate | null;
  /** At most two, sorted, present only when a non-zero score exists. */
  runnersUp: Candidate[];
}
