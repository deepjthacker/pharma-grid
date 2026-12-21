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
    .replace(/\b(and|with)\b/g, " ")
    .replace(/\b(?:ip|bp|usp)\b/g, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|g|mg|mcg|ug|μg|µg)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ml|ul|l))?\b/gi, " ")
    .replace(/[^a-z0-9.+-]+/g, " ")
    .replace(/\s+/g, " ")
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
  const concentration = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)\s*(kg|g|mg|mcg|ug|μg|µg)\s*\/\s*(?:([0-9]+(?:\.[0-9]+)?)\s*)?(ml|ul|l)$/i);
  if (concentration) {
    const numerator = canonicalAmount(Number(concentration[1]), concentration[2]);
    const denominator = canonicalAmount(Number(concentration[3] || 1), concentration[4]);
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

const RELEASE_ALIASES: Record<string, string> = {
  ir: "immediate_release", "immediate release": "immediate_release",
  sr: "sustained_release", "sustained release": "sustained_release",
  er: "extended_release", xr: "extended_release", "extended release": "extended_release",
  cr: "controlled_release", "controlled release": "controlled_release",
  mr: "modified_release", "modified release": "modified_release",
  dr: "delayed_release", "delayed release": "delayed_release",
  pr: "prolonged_release", "prolonged release": "prolonged_release",
  ec: "enteric_coated", "enteric coated": "enteric_coated",
  "gastro resistant": "enteric_coated", "gastro-resistant": "enteric_coated",
};

export function normalizeReleaseType(value: unknown): string {
  const cleaned = cleanWords(value).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return RELEASE_ALIASES[cleaned] || cleaned.replace(/\s+/g, "_");
}

export function normalizeDosageForm(value: unknown): string {
  const cleaned = cleanWords(value).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  // Release modifiers are compared independently, not as part of the dosage form.
  const withoutRelease = cleaned
    .replace(/\b(?:immediate|sustained|extended|controlled|modified|delayed|prolonged)\s+release\b/g, " ")
    .replace(/\b(?:ir|sr|er|xr|cr|mr|dr|pr|ec)\b/g, " ")
    .replace(/\benteric\s+coated\b/g, " ")
    .replace(/\bgastro\s+resistant\b/g, " ")
    .replace(/\s+/g, " ").trim();
  return FORM_ALIASES[withoutRelease] || withoutRelease;
}

export function compareIngredientSets(left: unknown, right: unknown): boolean | null {
  const a = normalizeIngredientSet(left);
  const b = normalizeIngredientSet(right);
  if (!a.length || !b.length) return null;
  return a.length === b.length && a.every((item, index) => item === b[index]);
}
