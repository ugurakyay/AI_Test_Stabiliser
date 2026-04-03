export type LocatorKind =
  | "css"
  | "getByText"
  | "getByRole"
  | "getByTestId"
  | "getByLabel"
  | "locator";

export interface TextLocatorCandidate {
  readonly kind: LocatorKind;
  readonly filePath: string;
  readonly selectorText: string;
  readonly line: number;
  readonly column: number;
  readonly context: string;
  readonly roleArg?: string;
  readonly nameArg?: string;
}

export interface AstExtractionResult {
  readonly filePath: string;
  readonly textLocators: readonly TextLocatorCandidate[];
}

