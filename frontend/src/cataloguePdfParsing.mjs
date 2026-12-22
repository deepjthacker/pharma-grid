const norm = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const COMPANY_CODE = /^(.+?)\s*\(([A-Z0-9][A-Z0-9-]{0,14})\)$/i;
const STOCK_VALUE = /^\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*$/;
const SERIAL_PRODUCT = /^\s*([0-9]{1,6})\s+(.+?)\s*$/;
const cleanRows = matrix => (matrix || []).map(row => (row || []).map(v => String(v ?? "").trim())).filter(row => row.some(Boolean));
export const hasTwoColumnProductHeader = row => {
  const cells = (row || []).map(norm);
  const compact = norm(cells.join(" "));
  const repeatedName = (compact.match(/name/g) || []).length >= 2;
  const hasSerial = cells.some(v => v === "sr" || v === "srno" || v === "serialno") || compact.includes("srname");
  const hasPack = cells.some(v => v.includes("purpack") || v === "pack" || v === "packsize") || compact.includes("purpack");
  return (cells.filter(v => v === "name" || v === "productname").length >= 2 || repeatedName) && hasSerial && hasPack;
};
export function classifyDistributorPdfMatrix(matrix) {
  const rows = cleanRows(matrix);
  const flat = rows.flat().map(norm);
  const hasProductHeader = flat.some(v => ["productname","product","medicinename"].includes(v));
  const hasCompanyHeader = flat.includes("companyname") || flat.includes("company");
  const hasAddressHeader = flat.some(v => ["address","companyaddress","registeredaddress"].includes(v));
  const hasCityHeader = flat.some(v => ["city","town","location"].includes(v));
  if (flat.some(v => v === "pharmaproductlist" || v === "pharmaceuticalproductlist") &&
      !rows.some(hasTwoColumnProductHeader) && rows.filter(row=>/^\d{1,4}\s+\S/.test(row.join(" "))).length >= 3) return "numbered_company_catalogue";
  const codedHeadings = rows.filter(row => row.length === 1 && COMPANY_CODE.test(row[0])).length;
  const stockPairs = rows.filter(row => row.length >= 2 && STOCK_VALUE.test(row[row.length - 1])).length;
  if (codedHeadings >= 1 && stockPairs >= 3) return "bulk_stock";
  if (!hasProductHeader && hasCompanyHeader && hasAddressHeader && hasCityHeader) return "company_directory";
  if (hasProductHeader || rows.some(hasTwoColumnProductHeader)) return "product_catalogue";
  return "unknown";
}
export function normalizeBulkStockMatrix(matrix) {
  const rows = cleanRows(matrix);
  const output = [["Product Name","Company Name","Source Section"]];
  let company = "", section = "";
  for (const row of rows) {
    if (row[0] === "__SOURCE_PAGE__") { company = ""; section = ""; continue; }
    const joined = row.join(" ").replace(/\s+/g," ").trim();
    const heading = row.length === 1 ? COMPANY_CODE.exec(row[0]) : null;
    if (heading) { company = heading[1].trim(); section = heading[2].trim(); continue; }
    if (/^(name|product|stock|bulk stock)$/i.test(joined)) continue;
    if (row.length < 2 || !STOCK_VALUE.test(row[row.length - 1])) continue;
    const product = row.slice(0,-1).join(" ").trim();
    if (product && !STOCK_VALUE.test(product)) output.push([product,company,section]);
  }
  if (output.length === 1) throw new Error("A bulk-stock layout was detected, but no product rows could be paired reliably. The PDF needs a layout-specific extraction review.");
  return output;
}
const isSerialCell = cell => SERIAL_PRODUCT.test(String(cell || ""));
const isLikelyCompanyHeading = cell => {
  const s = String(cell || "").trim();
  if (!s || s.length > 90 || isSerialCell(s)) return false;
  const n = norm(s);
  if (!n || ["sr","name","purpack","productlistcompanywisecompress","aakashmedicalagencies"].includes(n) || /\b(continued|continuation|contd|cont)\b/i.test(s)) return false;
  if (/^(page|mob|product list|address|bhuj|ahmedabad)/i.test(s)) return false;
  return /[A-Za-z]/.test(s) && s === s.toUpperCase() && !/\b(ML|GM|TAB|CAP|INJ)\b/i.test(s);
};
export function normalizeTwoColumnProductCatalogueMatrix(matrix) {
  const rows = cleanRows(matrix);
  const headerIndex = rows.findIndex(hasTwoColumnProductHeader);
  if (headerIndex < 0) throw new Error("The two-column product-list header could not be identified.");
  const output = [["Product Name","Company Name","Pack Size","Source Page","Source Column"]];
  let leftCompany = "", rightCompany = "";
  const priorPageMarker = rows.slice(0,headerIndex).reverse().find(row=>row[0]==="__SOURCE_PAGE__");
  let sourcePage = String(priorPageMarker?.[1] || "");
  const lastProductBySide = {left:-1,right:-1};
  for (const row of rows.slice(headerIndex + 1)) {
    if (row[0] === "__SOURCE_PAGE__") { sourcePage = String(row[1] || ""); leftCompany = ""; rightCompany = ""; lastProductBySide.left=-1; lastProductBySide.right=-1; continue; }
    if (hasTwoColumnProductHeader(row) || row.some(cell=>/^\s*page\s+\d+\s+of\s+\d+/i.test(cell))) continue;
    const serials = row.map((cell,index) => ({index,match:SERIAL_PRODUCT.exec(String(cell || ""))})).filter(x=>(row.length!==4 || x.index%2===0) && x.match && !/^\d+\s+(?:vials?|tabs?|caps?|pcs?|sachets?|ml|gm|gms|mg|bottles?)\.?$/i.test(String(row[x.index]||"").trim()));
    if (!serials.length) {
      const labels = row.filter(isLikelyCompanyHeading);
      if (labels.length >= 2) { leftCompany = labels[0]; rightCompany = labels[1]; lastProductBySide.left=-1; lastProductBySide.right=-1; }
      else if (labels.length === 1) {
        const at = row.findIndex(cell => isLikelyCompanyHeading(cell));
        const rightSide = row.length <= 2 ? at >= 1 : at >= 2;
        if (rightSide) { rightCompany = labels[0]; lastProductBySide.right=-1; }
        else { leftCompany = labels[0]; lastProductBySide.left=-1; }
      } else {
        // Merge wrapped text only when the extracted row preserves both column
        // positions. A one-cell continuation has no reliable side coordinate.
        if (row.length >= 2) {
          for (let cellIndex=0;cellIndex<row.length;cellIndex++) {
            const continuation=String(row[cellIndex]||"").trim();
            if (!continuation || isLikelyCompanyHeading(continuation)) continue;
            const side=cellIndex>=2?"right":"left";
            const target=lastProductBySide[side];
            if (target>0 && output[target][0] && !SERIAL_PRODUCT.test(continuation)) output[target][0]+=" "+continuation;
          }
        }
      }
      continue;
    }
    for (let i=0;i<serials.length;i++) {
      const current=serials[i], next=serials[i+1], end=next?next.index:row.length;
      let pack=row.slice(current.index+1,end).filter(Boolean).join(" ").trim();
      // When a PDF text layer collapses each half-page into one cell, the
      // serial, product and pack arrive together. Preserve the correct side
      // and split only an unambiguous trailing multipack token.
      const side=(current.index>=2 || (i>0 && current.index===1) || (row.length<=2 && current.index===1))?"right":"left";
      const company=side==="right"?rightCompany:leftCompany;
      let product=current.match[2].trim();
      if(!pack){
        const packed=product.match(/\s+(\d{1,3}\s*[xX×]\s*\d{1,4}(?:\s*[A-Za-z]{0,8})?)\s*$/);
        if(packed){pack=packed[1].trim();product=product.slice(0,packed.index).trim();}
      }
      if (!product) continue;
      output.push([product,company,pack,sourcePage,side]);
      lastProductBySide[side]=output.length-1;
    }
  }
  if (output.length===1) throw new Error("The two-column product list was detected, but no numbered product rows could be extracted.");
  return output;
}

/** Numbered single-column lists with a heading for each source group.
 * Group names are source labels and require administrator review.
 */
export function normalizeNumberedCompanyCatalogueMatrix(matrix) {
  const rows=cleanRows(matrix);
  const output=[["Product Name","Company Name","Pack Size","Source Page","Source Column"]];
  let page="",company="",started=false;
  const section=/^(?:tab(?:let)?s?|syp(?:rup)?s?|inj(?:ection)?s?|caps?(?:ules)?|drops?|respules?|other|sachets?|jars?)(?:\s*\([^)]*\))?\.?$/i;
  for(const row of rows){
    if(row[0]==="__SOURCE_PAGE__"){page=String(row[1]||"");continue;}
    const line=row.join(" ").trim();
    if(["pharmaproductlist","pharmaceuticalproductlist"].includes(norm(line))){started=true;continue;}
    if(!started)continue;
    const serial=/^\d{1,4}\s+(.+)$/.exec(line);
    if(serial){output.push([serial[1].trim(),company,"",page,"single"]);continue;}
    if(section.test(line)||/^page\b/i.test(line))continue;
    if(row.length===1 && line.length<=90 && /[A-Za-z]/.test(line) && line===line.toUpperCase() &&
       !/^\d/.test(line) && !/^(?:product|pharma)\s+list/i.test(line))company=line;
  }
  if(output.length===1)throw new Error("No numbered product rows could be extracted.");
  return output;
}

/** Preserve side and pack positions from the PDF text layer before parsing rows. */
export function positionTwoColumnPdfRows(items, pageWidth) {
  const lines=[];
  for(const item of [...items].sort((a,b)=>b.y-a.y||a.x-b.x)){
    let line=lines.find(x=>Math.abs(x.y-item.y)<=3);
    if(!line){line={y:item.y,items:[]};lines.push(line);}
    line.items.push(item);
  }
  const header=lines.find(line=>hasTwoColumnProductHeader([line.items.sort((a,b)=>a.x-b.x).map(i=>i.text)][0]));
  const pur=(header?.items||[]).filter(i=>/\bpur\b/i.test(i.text)).sort((a,b)=>a.x-b.x);
  const split=pageWidth/2;
  const leftPack=pur[0]?.x ?? pageWidth*0.385;
  const rightPack=pur[1]?.x ?? pageWidth*0.825;
  return lines.sort((a,b)=>b.y-a.y).map(line=>{
    const cells=[[],[],[],[]];
    for(const item of line.items.sort((a,b)=>a.x-b.x)){
      const side=item.x>=split?2:0;
      const pack=item.x>=(side===2?rightPack:leftPack)-10;
      cells[side+(pack?1:0)].push(item.text);
    }
    return cells.map(cell=>cell.join(" ").trim());
  }).filter(row=>row.some(Boolean));
}
