const norm = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const COMPANY_CODE = /^(.+?)\s*\(([A-Z0-9][A-Z0-9-]{0,14})\)$/i;
const STOCK_VALUE = /^\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*$/;

export function classifyDistributorPdfMatrix(matrix) {
  const rows = (matrix || []).map(row => (row || []).map(v => String(v ?? "").trim()).filter(Boolean)).filter(row => row.length);
  const flat = rows.flat().map(norm);
  const hasProductHeader = flat.some(v => ["productname", "product", "medicinename"].includes(v));
  const hasCompanyHeader = flat.includes("companyname") || flat.includes("company");
  const hasAddressHeader = flat.some(v => ["address", "companyaddress", "registeredaddress"].includes(v));
  const hasCityHeader = flat.some(v => ["city", "town", "location"].includes(v));
  const codedHeadings = rows.filter(row => COMPANY_CODE.test(row.join(" "))).length;
  const stockPairs = rows.filter(row => row.length >= 2 && STOCK_VALUE.test(row[row.length - 1])).length;
  if (codedHeadings >= 1 && stockPairs >= 3) return "bulk_stock";
  if (!hasProductHeader && hasCompanyHeader && hasAddressHeader && hasCityHeader) return "company_directory";
  if (hasProductHeader) return "product_catalogue";
  return "unknown";
}

export function normalizeBulkStockMatrix(matrix) {
  const rows = (matrix || []).map(row => (row || []).map(v => String(v ?? "").trim()).filter(Boolean)).filter(row => row.length);
  const output = [["Product Name", "Company Name", "Stock Quantity", "Source Section"]];
  let company = "";
  let section = "";
  for (const row of rows) {
    const joined = row.join(" ").replace(/\s+/g, " ").trim();
    const heading = COMPANY_CODE.exec(joined);
    if (heading) {
      company = heading[1].trim();
      section = heading[2].trim();
      continue;
    }
    if (/^(name|product|stock|bulk stock)$/i.test(joined)) continue;
    if (!company) continue;
    let product = "";
    let stock = "";
    if (row.length >= 2 && STOCK_VALUE.test(row[row.length - 1])) {
      stock = row[row.length - 1].replace(/,/g, "");
      product = row.slice(0, -1).join(" ").trim();
    } else {
      const inline = joined.match(/^(.+?)\s{2,}([0-9][0-9,]*(?:\.[0-9]+)?)$/);
      if (inline) {
        product = inline[1].trim();
        stock = inline[2].replace(/,/g, "");
      }
    }
    if (!product || !stock || !/^\d+(?:\.\d+)?$/.test(stock)) continue;
    output.push([product, company, stock, section]);
  }
  if (output.length === 1) throw new Error("A bulk-stock layout was detected, but no product/stock rows could be paired reliably. The PDF needs a layout-specific extraction review.");
  return output;
}
