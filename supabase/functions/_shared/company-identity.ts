/**
 * Conservative legal-entity name normalization.
 * This removes punctuation and common legal-form suffixes only; it does not
 * collapse parent/subsidiary, manufacturer/marketer, or brand relationships.
 */
const LEGAL_SUFFIXES = new Set([
  "private limited", "pvt ltd", "pvt limited", "private ltd",
  "limited", "ltd", "llp", "llc", "inc", "incorporated",
  "corporation", "corp", "company", "co",
]);

export function normalizeLegalCompanyName(value: unknown): string {
  const cleaned = String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  const words = cleaned.split(" ");
  while (words.length) {
    let removed = false;
    for (const suffix of [...LEGAL_SUFFIXES].sort((a, b) => b.split(" ").length - a.split(" ").length)) {
      const suffixWords = suffix.split(" ");
      if (words.length > suffixWords.length && suffixWords.every((word, index) => words[words.length - suffixWords.length + index] === word)) {
        words.splice(words.length - suffixWords.length, suffixWords.length);
        removed = true;
        break;
      }
    }
    if (!removed) break;
  }
  return words.join(" ");
}

export function sameLegalCompanyName(left: unknown, right: unknown): boolean | null {
  const a = normalizeLegalCompanyName(left);
  const b = normalizeLegalCompanyName(right);
  if (!a || !b) return null;
  return a === b;
}
