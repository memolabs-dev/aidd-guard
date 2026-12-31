# aidd-guard

Answers one question about a repository, deterministically: **which AIDD
acceptance criteria name a test that exists?**

It reads your task documents and the titles of your Vitest, Jest or `node:test`
tests. It
never runs the tests, never imports your code, and never calls a model. The same
input always produces the same bytes.

```sh
npx github:memolabs-dev/aidd-guard check
```

```
aidd-guard 0.2.0 · aidd_docs/tasks · 2 documents · 3 test titles (vitest)

1 criterion marked done names no test and no evidence.

  - The export streams rows instead of buffering them. [done]
      aidd_docs/tasks/2026_09/2026_09_11_export/plan.md:26 · the only matching test is skipped
      → export > streams rows instead of buffering them for a large account (0.7143)
  ? The export refuses a request that carries no session.
      aidd_docs/tasks/2026_09/2026_09_11_export/plan.md:27 · weak similarity, confirm or link it
      → export > refuses an anonymous visitor (0.2857)
  ? A large account streams rows instead of buffering them, so a thirty tho…
      aidd_docs/tasks/2026_09/2026_09_11_export/spec.md:21 · weak similarity, confirm or link it
      → export > streams rows instead of buffering them for a large account (0.4615)
  - Nothing here shares any word with a test title whatsoever.
      aidd_docs/tasks/2026_09/2026_09_11_export/spec.md:25 · no test shares a significant word

7 criteria: 2 name a test (2 by selector, 0 by similarity), 2 uncertain, 2 fail, 1 skip · 33.3% referenced
1 marked done, of which 1 with no test and no evidence.
Referenced is not verified: read the test to know what it proves.
```

That is the tool's own fixture repository, printed verbatim: two criteria linked
by a selector, one ticked box whose only matching test is `it.skip`.

## What it reads

- a row of the `## Test Scope` table of a phase, `Setup` and `Teardown` excepted.
  A phase with no such row is read from its `## Test acceptance criteria` table;
- a bullet under the `## Done-when` heading of a `spec.md`;
- a `- [ ]` or `- [x]` checkbox, which is what plans carried before phases had
  tables.

`## Hard constraints` is deliberately left out: a constraint bounds the solution,
it is not an outcome a test can be seen producing.

## Work marked done with nothing behind it

A phase whose status is `done` or `implemented`, or a ticked box, is a claim.
`aidd-guard` counts the claimed criteria that name no test and no evidence, and
you can fail a build on that count:

```sh
aidd-guard check --fail-claimed
```

## Name the test

At the end of the criterion, inside its table cell or its bullet:

```md
| Edge case | an empty file | exits 2 (test: "refuses an empty file") | cli |
```

The title is compared, exactly, with the test's own title and with its full name.
Use the full name when a title occurs more than once:
`(test: "export > refuses an anonymous visitor")`. A title built in a loop is
named as it is written in the source: `(test: "${host}: answers once")`.

For a behaviour proven by something else, name the file that shows it. The file
has to exist:

```md
| Edge case | resize the panel | nothing overlaps (evidence: "docs/panel-review.md") | browser |
```

And for what no machine can check, say why:

```md
- The legal retention notice is reviewed. (non-testable: "Requires a lawyer")
```

One annotation per criterion. A misspelled one is an error, never ignored. In a
table, write a pipe as `\|`.

> These annotations are an **aidd-guard convention, not AIDD syntax**. They sit in
> the text because the framework's plan validator refuses HTML comments, unknown
> headings and changed table headers. The HTML comments of aidd-guard 0.1 are
> still read.

## Referenced is not verified

A criterion can name a real, passing test whose assertions prove something else.
No static tool can tell, so this one never says "covered" or "verified":

- `referenced` means one test with that title exists and is not skipped;
- a title that does not exist, exists twice, or belongs to a skipped test fails;
- a link whose two ends have no word in common is flagged, `check it`. It is a
  hint, not a verdict: a correct link can be flagged, and a wrong one can share
  words.

The rest is a reading job. `--verbose` lists each criterion next to the test it
names, which is the list a reviewer needs.

## Paying down what is not linked

`check` says what names no test. `link` walks those criteria, shows the candidate
tests, and writes the one you pick at the end of the criterion.

```sh
aidd-guard link --limit 20        # twenty at a time
aidd-guard link --claimed         # work marked done first
aidd-guard link --dry-run         # decide everything, write nothing
```

```
[1/4] The export streams rows instead of buffering them.  [done]
        aidd_docs/tasks/2026_09/2026_09_11_export/plan.md:26  Acceptance criteria

  1) export > streams rows instead of buffering them for a large account
     src/export.test.ts:6  score 0.71  shared: export, streams, rows, instead, buffering  [test is skipped]
  2) export > writes the export as JSON
     src/export.test.ts:4  score 0.14  shared: export

  1-9 link to that test     /word search the test titles
  t <title> link to a title you type
  e <path> proven by that file instead of a test
  n <reason> not testable   s skip   q quit and write what is done
```

Best candidates come first. An existing annotation is never overwritten, and
quitting halfway keeps what was decided. Answers can come from a pipe, so a
session can be scripted.

## What similarity can and cannot do

With no selector, aidd-guard falls back to a Jaccard score over significant
words. Be clear about what that is: **it compares words, it does not translate
them.** French and English stopwords are merged so both languages are _cleaned_
the same way, but `changer` never becomes `change`. A criterion written in one
language and a test title written in another share tokens only by accident, and
a two-word accident is exactly the false positive a compliance tool must not
produce.

So the explicit selector is the mechanism, and similarity is a convenience for
repositories whose documents and tests are written in the same language. On a
bilingual repository, run with `--require-selector` and get an honest report
instead of a wall of near-zero scores.

The report always separates the asserted from the guessed. Numbers measured on the
AIDD framework repository, with commands and caveats, are in
[docs/measurements.md](docs/measurements.md).

## Use it as a gate

```sh
aidd-guard check --fail-on fail,uncertain     # nothing unlinked, nothing guessed
aidd-guard check --fail-claimed               # nothing marked done with nothing behind it
aidd-guard check --min-referenced-pct 80      # at least 80% of criteria name a test
aidd-guard check --require-selector           # similarity is not evidence here
```

Exit codes are distinct on purpose:

| Code | Meaning                                      |
| ---- | -------------------------------------------- |
| 0    | every gate you asked for held                |
| 1    | a gate was violated, and nothing else        |
| 2    | your input, option or annotation is at fault |
| 3    | aidd-guard's own bug                         |

A 2 and a 3 are never the same thing: collapsing them turns every regression of
this tool into a hunt through an innocent task document.

## Options

```
--tasks <path>          Task documents root (default: aidd_docs/tasks, then docs/tasks)
--docs <glob>           Documents to read, repeatable
                        (default: **/spec.md, **/plan.md, **/phase-*.md)
--code <path>           Where the tests live (default: the working directory)
--tests <glob>          Test files, repeatable (default: **/*.{test,spec}.*)
--runner vitest|jest|node  Skip runner detection (node: node --test)
--require-selector      A criterion with no explicit selector fails
--fail-on <verdicts>    Comma-separated: fail,uncertain,skip,referenced
--min-referenced <n>    Fail under n criteria that name a test
--min-referenced-pct <pct>  The same, as a share of checkable criteria
--fail-claimed          Fail when work marked done names no test and no evidence
--allow-empty           Do not fail when no task document is found
--format terminal|json  Output shape (default: terminal)
--verbose               List every criterion, not only what needs an action
--no-color              Never emit ANSI colour
```

`link` takes the same discovery options, plus `--limit`, `--claimed`,
`--order confidence|document`, `--max-candidates`, `--min-score` and `--dry-run`.

`--format json` is a contract: no timestamp, no absolute path, results sorted by
file then line, absent values `null` rather than omitted. Two runs on the same
input produce identical bytes, so a report can be diffed between commits.

## What it does not do

It does not run anything, and `check` writes nothing. It does not judge whether a
test proves the criterion that names it. It reads JavaScript and TypeScript tests
only, one test per criterion, and it does not see a test skipped through an
options object (`{ skip: true }`).

## Relationship to AIDD

This is a community tool. It is **not** an official
[AI-Driven Dev](https://github.com/ai-driven-dev) project and is not affiliated
with it; it reads the format that project defines. If the AIDD maintainers ever
want it under their own org, it is theirs for the asking.

`aidd` on npm is an unrelated framework by
[paralleldrive](https://github.com/paralleldrive/aidd). The AIDD framework this
tool reads publishes as [`@ai-driven-dev/cli`](https://www.npmjs.com/package/@ai-driven-dev/cli).

## Install

Straight from the repository, which needs nothing published anywhere:

```sh
npx github:memolabs-dev/aidd-guard check
```

The npm package is `@zoanlogia/aidd-guard`, and the binary it installs is
`aidd-guard`:

```sh
npm i -D @zoanlogia/aidd-guard      # pnpm add -D @zoanlogia/aidd-guard
```

How releases work, and why this repository stores no npm token:
[docs/publishing.md](docs/publishing.md).

Node 20.11 or later. One runtime dependency, `typescript`, used only to read
test titles from the syntax tree, because a regular expression breaks on the
apostrophes that real test titles contain.

## License

MIT © Guillaume Flambard
