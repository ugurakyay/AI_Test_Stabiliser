## playwright-healer

A self-healing Playwright locator system that automatically detects broken selectors and repairs them using a four-layer strategy: fuzzy text matching, DOM accessibility tree diffing, LLM fallback via Anthropic, and a runtime wrapper that ties everything together.

---
## How it works

When a Playwright locator fails, the healing pipeline runs through four strategies in order, stopping as soon as it finds a confident fix:

**Layer 1 — Text match**
For `getByText` and `getByLabel` locators, looks for the same text on the page. It is applied automatically only when the words are the same and just the formatting changed (case, spacing, punctuation). Similar text (Levenshtein 0.80 or above) is logged for human review and not applied.

**Layer 2 — DOM accessibility tree diffing**
Captures the page's accessibility tree and scores every node against the broken locator's intent (role, name, ARIA attributes, position). A confidence above 0.85 applies automatically; between 0.65 and 0.85 it is logged for human review and **not** applied, so the test still fails.

**Layer 3 — LLM fallback**
Sends the broken selector, DOM snapshot, and test context to Claude via the Anthropic API. The suggested selector is validated against the live DOM before being accepted. LLM results always require human review: they are logged, never applied.

**Layer 4 — Manual**
If nothing works, the failure is logged to `healing-report.json` with `strategy: "manual"` so you can find and fix it yourself.

Every healing decision — successful or not — is written to `healing-report.json` with a confidence score, strategy, and whether it was auto-applied.

---
## Installation

```bash
npm install
npx playwright install chromium
```

Copy the example env file and add your Anthropic API key:

```bash
cp .env.example .env
```

```
# .env
ANTHROPIC_API_KEY=sk-ant-...
```

---
## Quick start
Replace the Playwright import in your test files with the healer fixture:

```typescript
// Before
import { test, expect } from '@playwright/test'

// After
import { test, expect } from './src/runtime/fixture'
```

Then use `healingPage` instead of `page` for any locator you want self-healing on:

```typescript
import { test, expect } from './src/runtime/fixture'

test('login flow', async ({ healingPage }) => {
  await healingPage.goto('https://myapp.com/login')

  // This selector will be healed automatically if it breaks
  const btn = await healingPage.smartLocator('button[data-action="submit"]')
  await btn.click()

  // Standard Playwright methods are passed through unchanged
  await expect(healingPage.getByText('Welcome')).toBeVisible()
})
```

At the end of each test, `healing-report.json` is updated automatically.

---
## Running tests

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
  "original": "button[data-action=\"submit\"]",
  "healed": "page.getByTestId(\"submit-btn\")",
  "confidence": 0.91,
  "strategy": "dom-diff",
  "autoApplied": true
}
```

| Field | Description |
|---|---|
| `original` | The broken selector as written in the test |
| `healed` | The replacement or suggested selector, or `null` if nothing was found |
| `confidence` | 0–1 score from the winning strategy |
| `strategy` | `fuzzy-text`, `dom-diff`, `llm`, or `manual` |
| `autoApplied` | `true` if the fix was applied; `false` means it was only logged |
| `reason` | Why a suggestion was held for review (only when there is one) |

---
## Auto-apply rules

The system never auto-applies a fix when:

- A word in the text or accessible name changed ("Enable email alerts" / "Disable email alerts")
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

A custom ESLint rule blocks brittle CSS selectors at write time:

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
│   └── ast-cli.ts           # CLI: writes ast-report.json
├── dom/
│   ├── snapshot.ts          # Captures Playwright accessibility tree
│   ├── scorer.ts            # Scores AX nodes against a broken locator
│   └── serializer.ts        # Converts a scored node to a Playwright selector
├── healing/
│   ├── pipeline.ts          # Orchestrates all four healing layers
│   └── text-healer.ts       # Fuzzy text matching (Layer 1)
├── llm/
│   └── client.ts            # Anthropic API integration (Layer 3)
├── runtime/
│   ├── SelfHealingPage.ts   # Page wrapper with smartLocator()
│   ├── fixture.ts           # Playwright fixture: { healingPage }
│   ├── validator.ts         # Validates LLM suggestions against live DOM
│   ├── global-setup.ts      # Playwright global setup hook
│   └── global-teardown.ts   # Prints healing summary, sets exit code
└── reporter/
    └── healing-log.ts       # Accumulates and flushes healing-report.json
```

---
## Configuration

Edit `healer.config.ts` to adjust confidence thresholds:

```typescript
export const THRESHOLDS = {
  autoFix: 0.85,      // apply fix automatically
  suggestFix: 0.65,   // log for human review
  giveUp: 0.40,       // pass to LLM fallback
}
```

---
## Environment variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key for LLM fallback |

If `ANTHROPIC_API_KEY` is missing, the LLM layer is skipped silently — the other three layers still work.
