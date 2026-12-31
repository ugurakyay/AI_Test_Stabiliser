# @testmate-agent/core

[Türkçe](https://github.com/ugurakyay/AI_Test_Stabiliser/blob/main/docs/README.tr.md)

A self-healing Playwright locator system that automatically detects broken selectors and repairs them using a four-layer strategy: fuzzy text matching, DOM accessibility tree diffing, an optional LLM suggestion, and a runtime wrapper that ties everything together.

---
## How it works

When a Playwright locator fails, the healing pipeline runs through four strategies in order, stopping as soon as it finds a confident fix:

**Layer 1 — Text match**
For `getByText` and `getByLabel` locators, looks for the same text on the page. It is applied automatically only when the words are the same and just the formatting changed (case, spacing, quote style, punctuation at the end of a word). Similar text (Levenshtein 0.80 or above) is logged for human review and not applied.

**Layer 2 — DOM accessibility tree diffing**
Captures the page's accessibility tree and scores every node against the broken locator's intent (role and name). A confidence above 0.85 applies automatically; between 0.65 and 0.85 it is logged for human review and **not** applied, so the test still fails.

**Layer 3 — LLM fallback**
Optional. Sends the broken selector, the page's accessibility tree and the test context to the healer service, which asks an LLM. Nothing is sent unless all the `HEALER_*` variables below are set. The suggested selector is validated against the live DOM before being accepted. LLM results always require human review: they are logged, never applied.

**Layer 4 — Manual**
If nothing works, the failure is logged to `healing-report.json` with `strategy: "manual"` so you can find and fix it yourself.

Every healing decision — successful or not — is written to `healing-report.json` with a confidence score, strategy, and whether it was auto-applied.

---
## Installation

```bash
npm install -D @testmate-agent/core @playwright/test
npx playwright install chromium
```

---
## Quick start
Replace the Playwright import in your test files with the healer fixture:

```typescript
// Before
import { test, expect } from '@playwright/test'

// After
import { test, expect } from '@testmate-agent/core'
```

Then use `healingPage` instead of `page` for any locator you want self-healing on:

```typescript
import { test, expect } from '@testmate-agent/core'

test('login flow', async ({ healingPage }) => {
  await healingPage.goto('https://myapp.com/login')

  // This selector will be healed automatically if it breaks
  const btn = await healingPage.smartLocator('getByRole("button", { name: "Sign in…" })')
  await btn.click()

  // Standard Playwright methods are passed through unchanged
  await expect(healingPage.getByText('Welcome')).toBeVisible()
})
```

`smartLocator` takes CSS, or one `getBy…` call written as a string with plain values. Regular expressions, variables and chained calls are refused with an error.

Only locators with text can be healed: `getByRole` with a name, `getByText` and `getByLabel`. When a CSS selector, test id, placeholder, alt text or title breaks, it is logged for you to fix.

At the end of each test, `healing-report.json` is updated automatically.

Both steps are optional, but recommended. Add them to `playwright.config.ts` to start every run with a new report and to fail the run when a locator needs review:

```typescript
export default defineConfig({
  globalSetup: require.resolve('@testmate-agent/core/global-setup'),
  globalTeardown: require.resolve('@testmate-agent/core/global-teardown')
})
```

In an ES module project (`"type": "module"`), use `fileURLToPath(import.meta.resolve('…'))` from `node:url` instead of `require.resolve('…')`.

---
## Running this project's own tests

```bash
# Unit tests (no browser required)
npm run test:unit

# End-to-end tests (requires Chromium)
npm run test:e2e
```

---
## healing-report.json

Every healing attempt is logged here. Example entry:

```json
{
  "timestamp": "2026-04-03T10:00:00.000Z",
  "testFile": "tests/login.spec.ts",
  "original": "Sign in…",
  "healed": "page.getByRole(\"button\", { name: \"Sign in\", exact: true })",
  "confidence": 1,
  "strategy": "dom-diff",
  "autoApplied": true
}
```

| Field | Description |
|---|---|
| `original` | The text or name of the broken locator, or the selector itself when it is CSS |
| `healed` | The replacement or suggested selector, or `null` if nothing was found |
| `confidence` | 0–1 score from the winning strategy |
| `strategy` | `fuzzy-text`, `dom-diff`, `llm`, or `manual` |
| `autoApplied` | `true` if the fix was applied; `false` means it was only logged |
| `reason` | Why a suggestion was held for review (only when there is one) |

---
## Auto-apply rules

The system never auto-applies a fix when:

- A word in the text or accessible name changed ("Enable email alerts" / "Disable email alerts"), or a mark that can change the meaning ("Resign" / "Re-sign", "Grade B-" / "Grade B")
- The original locator still finds something: several matches are ambiguous, not broken
- A state in the locator no longer holds (`checked: true` on an unchecked box)
- The healed selector doesn't match exactly one element on the page
- The accessibility-tree confidence is below 0.85
- The accessibility-tree candidate has a different role, or its name similarity is below 0.6
- Two accessibility-tree candidates have nearly equal scores (difference < 0.05)
- The suggestion came from the LLM

Planned, **not implemented yet**:

- Never auto-apply when the test file name contains `payment`, `checkout`, `auth`, `login` or `stripe`
- Never auto-apply when the same selector has failed healing more than 3 times

---
## ESLint rule

In this repository, a custom ESLint rule blocks brittle CSS selectors at write time. It is not part of the npm package:

```typescript
// This triggers an ESLint error
page.locator('div > span:nth-child(2)')

// These are fine
page.getByTestId('submit-btn')
page.getByRole('button', { name: 'Submit' })
```

Run the linter:

```bash
npm run lint
```

---
## Project structure

```
src/
├── ast/
│   ├── ast-extractor.ts     # Extracts locators from test files via AST
│   ├── ast-types.ts         # TypeScript types for locator candidates
│   ├── selector-string.ts   # Reads selector strings given to smartLocator()
│   └── ast-cli.ts           # CLI: writes ast-report.json
├── dom/
│   ├── snapshot.ts          # Captures Playwright accessibility tree
│   ├── scorer.ts            # Scores AX nodes against a broken locator
│   └── serializer.ts        # Converts a scored node to a Playwright selector
├── healing/
│   ├── pipeline.ts          # Orchestrates all four healing layers
│   ├── text-healer.ts       # Text matching (Layer 1)
│   └── words.ts             # Decides whether two labels have the same words
├── llm/
│   └── client.ts            # Healer service client (Layer 3)
├── runtime/
│   ├── SelfHealingPage.ts   # Page wrapper with smartLocator()
│   ├── fixture.ts           # Playwright fixture: { healingPage }
│   ├── validator.ts         # Turns selector strings into locators and checks them
│   ├── global-setup.ts      # Starts each run with a new report
│   └── global-teardown.ts   # Prints the summary, fails the run on open reviews
└── reporter/
    └── healing-log.ts       # Accumulates and flushes healing-report.json
```

---
## Environment variables

All of them are for the optional healer service. Unless all four are set, nothing is sent and the LLM layer is skipped; the other layers still work.

| Variable | Description |
|---|---|
| `HEALER_SERVICE_TOKEN` | Service token |
| `HEALER_TENANT_ID` | Tenant ID |
| `HEALER_PROJECT_ID` | Project ID |
| `HEALER_API_BASE` | Address of your healer service. There is no default |

With them set, every healing decision is also reported to the service.
