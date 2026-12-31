# aidd-guard

## Target

Report, deterministically, which AIDD acceptance criteria name a test that exists.

## Hard constraints

- No model is ever called, and no test is ever executed.
- One runtime dependency, `typescript`, used only to read test titles.
- Two identical runs produce identical bytes.

## Non-goals

- Judging whether a test is any good, or proves the criterion that names it.
- Reading a format other than AIDD task documents.
- Writing anything into a task document without being asked.

## Done-when

- A bullet under the Done-when heading of a spec is read as one criterion. (test: "reads the bullets under the Done-when heading")
- A bullet written outside that section is not a criterion. (test: "ignores bullets outside the Done-when section")
- An acceptance checkbox is read as a criterion, and its ticked state is carried. (test: "reads a checkbox anywhere in the document, with its state")
- The bulleted body of a template's instruction comment never becomes a criterion. (test: "ignores the bulleted body of a multi-line HTML comment")
- A bullet inside a fenced block never becomes a criterion. (test: "ignores bullets and boxes inside a fenced block")
- A criterion that wrapped onto the next line is read whole. (test: "joins a criterion that wrapped onto the next line")
- An unfilled template placeholder is reported, never counted. (test: "drops an unfilled template placeholder and says so")
- Ticking a box leaves the criterion's identifier unchanged. (test: "does not change when the box is ticked")
- Writing the first selector leaves every identifier unchanged. (test: "does not change when a selector is added")
- A criterion linked by an explicit selector is referenced, and says it was the selector. (test: "references a criterion linked by a leaf selector")
- A selector naming a title that occurs twice is refused rather than guessed. (test: "refuses a selector whose title occurs twice, rather than picking one")
- A criterion whose only matching test is skipped never counts as referenced. (test: "a repository that uses selectors > never reads a skipped test as a reference")
- Work marked done with nothing behind it is counted apart from every other gap. (test: "the summary > counts work marked done with nothing behind it")
- Work marked done and backed by a reason or an evidence file is not an empty claim. (test: "does not call a claim backed by a reason or a file empty")
- The gate fails a build when work marked done names nothing. (test: "fails work marked done with nothing behind it under --fail-claimed")
- A task root holding no document is an error, never a silent success. (test: "refuses a task root holding no document, which would report a false success")
- Two runs on the same input produce the same bytes. (test: "produces identical bytes for two identical runs")
- No absolute path ever reaches the report. (test: "holds no absolute path")
- A mistyped option is refused, never ignored. (test: "refuses an unknown option instead of ignoring it")
- A violated gate exits 1, and a bad input exits 2. (test: "exits 1, not 2, when only a gate was violated")
- A criterion that already carries an annotation is never walked again, and never
  overwritten. (test: "never touches a criterion that already carries an annotation")
- The selector written by `link` lands at the end of the criterion, and `check` then reads it. (test: "writes the selector, and check then reads it")
- An annotation is written after the last line of a criterion that wrapped. (test: "writes after the last line of a criterion that wrapped")
- A `link` session driven by a pipe decides exactly what a typed one would. (test: "answers every proposal from the script, in order")
- Input that runs out ends the session and keeps what was decided, rather than failing. (test: "quits when the input runs out, rather than throwing")
- Nothing is written under `--dry-run`. (test: "writes nothing under --dry-run")
- The command works when a package manager runs it through a symlink, not only
  when it is run by path. (test: "prints its report rather than exiting silently")
- A Test Scope row is read as one behaviour, setup and teardown excepted. (test: "reads a Test Scope row as one behaviour, and skips setup and teardown")
- A phase that lists no behaviour is read from its acceptance table. (test: "falls back to the acceptance table when no behaviour is listed")
- A phase's status says whether its rows are claimed. (test: "takes the claim from the phase status")
- A link whose test shares no word with the criterion is flagged. (test: "flags a link whose test shares no word with the criterion")
- Evidence other than a test counts only when the file exists. (test: "accepts evidence other than a test only when the file exists")
- A misspelled annotation is an error, never ignored. (test: "refuses a misspelled or misplaced annotation rather than ignoring it")
- Linking a table row changes its cell and nothing else in the phase. (test: "writes inside a table cell and changes nothing else in the phase")
- Naming a document or a folder reads that and nothing else. (test: "reads one document when given its path")
- A branch answers for the documents it changed, and not for the others. (test: "leaves out the documents the branch did not touch")
- Work that is not committed yet is part of what the branch changed. (test: "sees work that is not committed yet")
- A renamed test is reported even when the document that names it did not change. (test: "still reports a link that a renamed test broke in an unchanged document")
- A git ref that cannot be compared is an error, never an empty success. (test: "refuses a ref it cannot compare with, rather than reporting nothing to do")
- A long report stops at twenty criteria and says how many it left out. (test: "lists twenty criteria, says how many it left out, and lists all with --verbose")
- The published package installs and runs on a machine that has never seen it. (non-testable: "Proven by a release, not by a unit test: the published tarball is checked by hand on a clean machine.")

## Stakeholders

- Decider: Guillaume Flambard
- Consumer: any repository that writes AIDD task documents
