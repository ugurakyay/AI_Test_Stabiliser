# Changelog

## 0.2.0

0.1.0 could not be used: importing it failed with "Cannot find module 'ts-morph'". This is the first working version on npm.

**Safer healing**
- A heal is applied only when the words are the same and just the formatting changed. "Enable email alerts" never becomes "Disable email alerts".
- Suggestions that need review, including every LLM suggestion, are logged and never applied.
- Ambiguous, hidden and state-changed targets are not healed.
- The accessibility layer works with current Playwright versions again. Playwright 1.50 or newer is needed.

**Report**
- Parallel workers no longer lose entries, and each entry names its test file.
- New `@testmate-agent/core/global-setup` and `/global-teardown`: a new report per run, and a failing run when a locator needs review.

**Healer service**
- There is no default address any more. Nothing is sent unless `HEALER_API_BASE` and the other three `HEALER_*` variables are set.

Selector strings accept options such as `{ exact: true }`. Unused dependencies are gone; the package has none of its own.

Thanks to Suneet Malhotra for finding the unsafe heals and testing the fixes.
