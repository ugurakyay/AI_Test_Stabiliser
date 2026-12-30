/**
 * True when two labels have the same words and differ only in formatting:
 * letter case, spacing, or punctuation such as "check-out" / "checkout".
 *
 * Edit distance can't decide this. "Enable email alerts" and "Disable email
 * alerts" are 85% similar, and longer labels score even higher, so any changed
 * word has to be looked at by a person. Punctuation next to a digit is kept:
 * "1.5" and "15" are different values.
 */
export function sameWords(a: string, b: string): boolean {
  const normalize = (value: string): string =>
    value
      .normalize("NFKC")
      .replace(/(?<!\d)[-‐‑'’.,:;!…](?!\d)/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const left = normalize(a);
  return left.length > 0 && left === normalize(b);
}
