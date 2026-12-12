import test from "node:test";
import assert from "node:assert/strict";
import { buildDirectoryCsvBackup, buildDirectoryExcelXml, buildDirectoryJsonBackup, getDirectoryBackupCounts } from "./directoryBackup.mjs";

test("JSON backup preserves table structure, nested values and exact counts", () => {
  const data = {
    companies: [{ id: "c1", name: "A&B Pharma", metadata: { regions: ["Gujarat", "Rajasthan"] } }],
    products: [{ id: "p1", ingredients: [{ name: "Paracetamol", strength: "650 mg" }] }],
    empty_table: [],
  };
  const parsed = JSON.parse(buildDirectoryJsonBackup(data, "2026-12-12T00:00:00.000Z"));
  assert.equal(parsed.record_count, 2);
  assert.equal(parsed.table_count, 3);
  assert.deepEqual(parsed.table_counts, { companies: 1, products: 1, empty_table: 0 });
  assert.equal(parsed.tables.companies[0].metadata.regions[1], "Rajasthan");
  assert.equal(parsed.tables.products[0].ingredients[0].strength, "650 mg");
});

test("CSV backup includes table names, UTF-8 BOM, quoting and formula-injection protection", () => {
  const csv = buildDirectoryCsvBackup({
    companies: [{ name: "A&B, Pharma", note: 'said "hello"\nnext line', formula: "=HYPERLINK(1)" }],
    products: [{ name: "Product X", strength: "650 mg" }],
  });
  assert.ok(csv.startsWith("\\uFEFF"));
  assert.ok(csv.includes('"table_name","name","note","formula","strength"'));
  assert.ok(csv.includes('"A&B, Pharma"'));
  assert.ok(csv.includes('"said ""hello""\nnext line"'));
  assert.ok(csv.includes('"'=HYPERLINK(1)"'));
  assert.ok(csv.includes('"products","Product X"'));
});

test("Excel XML escapes cell values and creates a sheet for empty tables", () => {
  const xml = buildDirectoryExcelXml({
    companies: [{ name: "A&B <Pharma>", note: '"official"' }],
    empty_table: [],
  });
  assert.ok(xml.startsWith('<?xml version="1.0"'));
  assert.ok(xml.includes("A&amp;B &lt;Pharma&gt;"));
  assert.ok(xml.includes("&quot;official&quot;"));
  assert.equal((xml.match(/<Worksheet /g) || []).length, 2);
});

test("large exports retain all 73,012 rows and split Excel sheets before the row limit", () => {
  const rows = Array.from({ length: 73012 }, (_, index) => ({ id: index + 1, name: "Product " + (index + 1) }));
  const data = { admin_catalogue_import_rows: rows };
  const counts = getDirectoryBackupCounts(data);
  assert.equal(counts.recordCount, 73012);
  const json = JSON.parse(buildDirectoryJsonBackup(data));
  assert.equal(json.tables.admin_catalogue_import_rows.length, 73012);
  assert.equal(json.table_counts.admin_catalogue_import_rows, 73012);
  const csv = buildDirectoryCsvBackup(data);
  assert.ok(csv.includes('"73012","Product 73012"'));
  assert.equal(csv.split("\\r\\n").length, 73013);
  const excel = buildDirectoryExcelXml(data);
  assert.equal((excel.match(/<Worksheet /g) || []).length, 2);
  assert.ok(excel.includes("Product 73012"));
  assert.equal((excel.match(/<Row>/g) || []).length, 73015);
});
