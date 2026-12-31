export { test, expect } from "./runtime/fixture";
export { SelfHealingPage } from "./runtime/SelfHealingPage";
export { healLocator } from "./healing/pipeline";
export { validateSelector } from "./runtime/validator";
export { HealingLogger } from "./reporter/healing-log";
export { extractLocatorsFromString } from "./ast/selector-string";
export type { HealingEntry } from "./reporter/healing-log";
export type { TextLocatorCandidate, LocatorKind } from "./ast/ast-types";
