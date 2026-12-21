/**
 * Conservative deterministic normalization for pharmaceutical identity checks.
 * This helper does not infer therapeutic equivalence or resolve ambiguous abbreviations.
 */
const INGREDIENT_ALIASES: Record<string, string> = {
  acetaminophen: "paracetamol",
  paracetamol: "paracetamol",
  "ascorbic acid": "ascorbic acid",
  "vitamin c": "ascorbic acid",
  "calcium carbonate": "calcium carbonate",
  "cholecalciferol": "cholecalciferol",
  "colecalciferol": "cholecalciferol",
  "cyanocobalamin": "cyanocobalamin",
  "methylcobalamin": "methylcobalamin",
};

function cleanWords(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[®™©]/g, "")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeIngredient(value: unknown): string {
  const cleaned = cleanWords(value)
    .replace(/\\b(and|with)\\b/g, " ")
    .replace(/\\b(?:ip|bp|usp)\\b/g, " ")
    .replace(/\\b\\d+(?:\\.\\d+)?\\s*(?:kg|g|mg|mcg|ug|μg|µg)(?:\\s*\\/\\s*\\d+(?:\\.\\d+)?\\s*(?:l|ml|ul))?\\b/gi, " ")
    .replace(/[^a-z0-9.+-]+/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
  return INGREDIENT_ALIASES[cleaned] || cleaned;
}

export function normalizeIngredientSet(values: unknown): string[] {
  const list = Array.isArray(values)
    ? values
    : String(values ?? "").split(/[+,;\n]/);
  return [...new Set(list.map(normalizeIngredient).filter(Boolean))].sort();
}

function canonicalAmount(value: number, unit: string): string | null {
  const normalizedUnit = unit.toLowerCase().replace(/μ/g, "u").replace(/µ/g, "u");
  const factors: Record<string, number> = {
    kg: 1_000_000, g: 1_000, mg: 1, ug: 0.001, mcg: 0.001,
    l: 1_000_000, ml: 1_000, ul: 1,
  };
  const factor = factors[normalizedUnit];
  if (!factor) return null;
  const amount = Number((value * factor).toPrecision(12));
  return String(amount);
}

/**
 * Canonicalizes simple mass/volume strengths and concentrations.
 * E.g. 0.5 g -> 500 mg; 125 mg/5 mL -> 25 mg/mL.
 * IU, percentages, ratios, and multi-component expressions remain textual.
 */
export function normalizeStrength(value: unknown): string {
  const cleaned = cleanWords(value).replace(/,/g, ".");
  if (!cleaned) return "";
  const concentration = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)\s*(kg|g|mg|mcg|ug|μg|µg)\s*\/\s*([0-9]+(?:\.[0-9]+)?)\s*(l|ml|ul)$/i);
  if (concentration) {
    const numerator = canonicalAmount(Number(concentration[1]), concentration[2]);
    const denominator = canonicalAmount(Number(concentration[3]), concentration[4]);
    if (numerator !== null && denominator !== null && Number(denominator) !== 0) {
      return `${Number((Number(numerator) / Number(denominator) * 1000).toPrecision(12))} mg/ml-equivalent`;
    }
  }
  const simple = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)\s*(kg|g|mg|mcg|ug|μg|µg)$/i);
  if (simple) {
    const amount = canonicalAmount(Number(simple[1]), simple[2]);
    if (amount !== null) return `${amount} base-mass-unit`;
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

const FORM_ALIASES: Record<string, string> = {
  tab: "tablet", tabs: "tablet", tablet: "tablet", tablets: "tablet",
  cap: "capsule", caps: "capsule", capsule: "capsule", capsules: "capsule",
  syp: "syrup", syrup: "syrup",
  susp: "suspension", suspension: "suspension",
  inj: "injection", injection: "injection",
  sol: "solution", solution: "solution",
  crm: "cream", cream: "cream",
  oint: "ointment", ointment: "ointment",
};

export function normalizeDosageForm(value: unknown): string {
  const cleaned = cleanWords(value).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  return FORM_ALIASES[cleaned] || cleaned;
}

export function compareIngredientSets(left: unknown, right: unknown): boolean | null {
  const a = normalizeIngredientSet(left);
  const b = normalizeIngredientSet(right);
  if (!a.length || !b.length) return null;
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
