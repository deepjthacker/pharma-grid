import { assertEquals } from "jsr:@std/assert@1";
import {
  compareIngredientSets,
  normalizeDosageForm,
  normalizeIngredient,
  normalizeIngredientSet,
  normalizeReleaseType,
  normalizeStrength,
} from "./pharma-identity.ts";

Deno.test("normalizes only explicit ingredient aliases", () => {
  assertEquals(normalizeIngredient(" Acetaminophen "), "paracetamol");
  assertEquals(normalizeIngredient("PARACETAMOL"), "paracetamol");
  assertEquals(normalizeIngredient("Methylcobalamin"), "methylcobalamin");
  assertEquals(normalizeIngredient("Paracetamol IP 500 mg"), "paracetamol");
  assertEquals(normalizeIngredientSet(["Paracetamol", "acetaminophen"]), ["paracetamol"]);
});

Deno.test("keeps fixed-dose combinations distinct from single ingredients", () => {
  assertEquals(compareIngredientSets(["Paracetamol", "Caffeine"], ["Paracetamol"]), false);
  assertEquals(compareIngredientSets(["Paracetamol", "Caffeine"], ["Caffeine", "Paracetamol"]), true);
  assertEquals(compareIngredientSets([], ["Paracetamol"]), null);
});

Deno.test("canonicalizes equivalent mass strengths without rounding mismatches", () => {
  assertEquals(normalizeStrength("0.5 g"), normalizeStrength("500 mg"));
  assertEquals(normalizeStrength("500 mg"), normalizeStrength("500.0 mg"));
  assertEquals(normalizeStrength("650 mg"), normalizeStrength("650 mg"));
  assertEquals(normalizeStrength("500 mg") === normalizeStrength("650 mg"), false);
});

Deno.test("canonicalizes simple concentration units", () => {
  assertEquals(normalizeStrength("125 mg/5 mL"), normalizeStrength("25 mg/ml"));
  assertEquals(normalizeStrength("250 mg/5 ml"), normalizeStrength("50 mg/ml"));
});

Deno.test("normalizes common dosage form abbreviations", () => {
  assertEquals(normalizeDosageForm("TAB"), "tablet");
  assertEquals(normalizeDosageForm("Capsules"), "capsule");
  assertEquals(normalizeDosageForm("SR Tablet"), "sr tablet");
});


Deno.test("separates release modifiers from dosage form", () => {
  assertEquals(normalizeDosageForm("SR Tablet"), "tablet");
  assertEquals(normalizeDosageForm("Extended Release Tablet"), "tablet");
  assertEquals(normalizeDosageForm("Enteric Coated Tablet"), "tablet");
  assertEquals(normalizeReleaseType("SR"), "sustained_release");
  assertEquals(normalizeReleaseType("Sustained Release"), "sustained_release");
  assertEquals(normalizeReleaseType("ER"), "extended_release");
  assertEquals(normalizeReleaseType("XR"), "extended_release");
  assertEquals(normalizeReleaseType("CR"), "controlled_release");
  assertEquals(normalizeReleaseType("MR"), "modified_release");
  assertEquals(normalizeReleaseType(""), "");
});
