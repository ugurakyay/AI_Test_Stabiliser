/**
 * True when two labels have the same words and differ only in formatting:
 * letter case, spacing, the style of a quote or dash, or punctuation at the end
 * of a word ("Loading..." / "Loading").
 *
 * Edit distance can't decide this. "Enable email alerts" and "Disable email
 * alerts" are 85% similar, and longer labels score even higher, so any changed
 * word has to be looked at by a person. Marks that can change the meaning are
 * kept: "Resign" / "Re-sign", "Grade B-" / "Grade B", "were" / "we're" and
 * "1.5" / "15" are all different.
 */
export function sameWords(a: string, b: string): boolean {
  const left = normalizeWords(a);
  return left.length > 0 && left === normalizeWords(b);
}

export function normalizeWords(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐‑]/g, "-")
    .replace(/(?<=\p{L}["')]?)[.,:;!…]+(?=\s|$)/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Levenshtein similarity, from 0 (nothing in common) to 1 (equal). */
export function similarity(a: string, b: string): number {
  const length = Math.max(a.length, b.length);
  if (length === 0) {
    return 1;
  }

  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + cost
      );
    }
    previous = current;
  }
  return 1 - previous[b.length] / length;
}
