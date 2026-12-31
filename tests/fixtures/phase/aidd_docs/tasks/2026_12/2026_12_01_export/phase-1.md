---
status: done
---

# Instruction: Export an account

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── src/
    └── export.ts ✅
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | create an account with two orders | ready state | system |
| Happy path | export the account | the account is written as JSON (test: "writes the account as JSON") | api |
| Edge case  | an anonymous visitor exports | 401, nothing is written (test: "renders the footer") | api |
| Edge case  | download the file in a browser | it is offered under its real name (evidence: "docs/download-review.md") | browser |
| Edge case  | the disk is full | the screen says so (evidence: "docs/missing.md") | browser |
| Edge case  | the network drops | the export starts again (test: "retries") | api |
| Edge case  | a closed account | the archive is served | api |
| Teardown   | delete the account | baseline restored | system |

## Tasks to do

### `1)` Export

> One file per account.

1. Write `src/export.ts`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | every Test Scope row passes |
