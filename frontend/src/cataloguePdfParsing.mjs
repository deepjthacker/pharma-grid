const norm = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const COMPANY_CODE = /^(.+?)\\s*\\(([A-Z0-9][A-Z0-9-]{0,14})\\)$/i;
const STOCK_VALUE = /^\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*$/;
const SERIAL_PRODUCT = /^\\s*([0-9]{1,6})\\s+(.+?)\\s*$/;

const cleanRows = matrix => (matrix || [])
  .map(row => (row || []).map(v => String(v ?? "").trim()).filter(Boolean))
  .filter(row => row.length);

const isTwoColumnProductHeader = row => {
  const cells = (row || []).map(norm);
  const nameCount = cells.filter(v => v === "name" || v === "productname").length;
  const hasSerial = cells.some(v => v === "sr" || v === "srno" || v === "serialno");
  const hasPack = cells.some(v => v.includes("purpack") || v === "pack" || v === "packsize");
  return nameCount >= 2 && hasSerial && hasPack;
};

export function classifyDistributorPdfMatrix(matrix) {
  const rows = cleanRows(matrix);
  const flat = rows.flat().map(norm);
  const hasProductHeader = flat.some(v => ["productname", "product", "medicinename"].includes(v));
  const hasCompanyHeader = flat.includes("companyname") || flat.includes("company");
  const hasAddressHeader = flat.some(v => ["address", "companyaddress", "registeredaddress"].includes(v));
  const hasCityHeader = flat.some(v => ["city", "town", "location"].includes(v));
  // A company heading must occupy its own extracted row. Otherwise a second
  // column such as "WIN-MEDICARE PVT. LTD. (OTC)" can be misread as a code.
  const codedHeadings = rows.filter(row => row.length === 1 && COMPANY_CODE.test(row[0])).length;
  const stockPairs = rows.filter(row => row.length >= 2 && STOCK_VALUE.test(row[row.length - 1])).length;
  if (codedHeadings >= 1 && stockPairs >= 3) return "bulk_stock";
  if (!hasProductHeader && hasCompanyHeader && hasAddressHeader && hasCityHeader) return "company_directory";
  if (hasProductHeader || rows.some(isTwoColumnProductHeader)) return "product_catalogue";
  return "unknown";
}

export function normalizeBulkStockMatrix(matrix) {
  const rows = cleanRows(matrix);
  const output = [["Product Name", "Company Name", "Source Section"]];
  let company = "";
  let section = "";
  for (const row of rows) {
    const joined = row.join(" ").replace(/\\s+/g, " ").trim();
    const heading = row.length === 1 ? COMPANY_CODE.exec(row[0]) : null;
    if (heading) {
      company = heading[1].trim();
      section = heading[2].trim();
      continue;
    }
    if (/^(name|product|stock|bulk stock)$/i.test(joined)) continue;
    if (!company) continue;
    // Bulk-stock product rows must carry an explicit numeric stock cell.
    // Do not turn unlabelled company headings, page footers or report metadata
    // into products and never carry stock quantity into the output.
    if (row.length < 2 || !STOCK_VALUE.test(row[row.length - 1])) continue;
    const product = row.slice(0, -1).join(" ").trim();
    if (!product || STOCK_VALUE.test(product)) continue;
    output.push([product, company, section]);
  }
  if (output.length === 1) throw new Error("A bulk-stock layout was detected, but no product rows could be paired reliably. The PDF needs a layout-specific extraction review.");
  return output;
}

export function normalizeTwoColumnProductCatalogueMatrix(matrix) {
  const rows = cleanRows(matrix);
  const headerIndex = rows.findIndex(isTwoColumnProductHeader);
  if (headerIndex < 0) throw new Error("The two-column product-list header could not be identified.");
  const output = [["Product Name", "Company Name", "Pack Size", "Source Section"]];
  for (const row of rows.slice(headerIndex + 1)) {
    const productCells = [];
    for (let i = 0; i < row.length; i++) {
      const match = SERIAL_PRODUCT.exec(row[i]);
      if (match) productCells.push({ index: i, name: match[2].trim() });
    }
    if (!productCells.length) continue;
    for (let i = 0; i < productCells.length; i++) {
      const current = productCells[i];
      const next = productCells[i + 1];
      const end = next ? next.index : row.length;
      const pack = row.slice(current.index + 1, end).join(" ").trim();
      output.push([current.name, "", pack, ""]);
    }
  }
  if (output.length === 1) throw new Error("The two-column product list was detected, but no numbered product rows could be extracted.");
  return output;
}
