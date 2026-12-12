export function getDirectoryBackupCounts(data) {
  const tableCounts = Object.fromEntries(Object.entries(data).map(([table, rows]) => [table, rows.length]));
  return {
    tableCounts,
    tableCount: Object.keys(tableCounts).length,
    recordCount: Object.values(tableCounts).reduce((sum, count) => sum + count, 0),
  };
}

export function buildDirectoryJsonBackup(data, createdAt = new Date().toISOString()) {
  const { tableCounts, tableCount, recordCount } = getDirectoryBackupCounts(data);
  return JSON.stringify({
    format: "pharma-grid-full-directory-backup",
    format_version: 1,
    created_at: createdAt,
    project: "Pharma Grid",
    record_count: recordCount,
    table_count: tableCount,
    table_counts: tableCounts,
    tables: data,
  }, null, 2);
}

function csvCell(value) {
  let text = value === null || value === undefined
    ? ""
    : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (typeof value === "string" && /^\\s*[-=+@]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function buildDirectoryCsvBackup(data) {
  const rows = Object.entries(data).flatMap(([table, records]) =>
    records.map(record => ({ table_name: table, ...record }))
  );
  const headers = ["table_name", ...new Set(rows.flatMap(row => Object.keys(row).filter(key => key !== "table_name")))];
  const csv = [
    headers.map(header => csvCell(header)).join(","),
    ...rows.map(row => headers.map(header => csvCell(row[header])).join(",")),
  ].join("\\r\\n");
  return "\\uFEFF" + csv;
}

function xmlEscape(value) {
  return String(value ?? "")
    .replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildDirectoryExcelXml(data) {
  const sheets = [];
  for (const [table, rows] of Object.entries(data)) {
    const headers = [...new Set(rows.flatMap(row => Object.keys(row)))];
    if (!headers.length) headers.push("No records");
    const chunks = Math.max(1, Math.ceil((rows.length + 1) / 60000));
    for (let part = 0; part < chunks; part++) {
      const slice = rows.slice(part * 59999, (part + 1) * 59999);
      const suffix = chunks > 1 ? "_" + (part + 1) : "";
      const sheetName = (table.slice(0, 31 - suffix.length) + suffix).replace(/[\\\\/?*\\[\\]:]/g, "_");
      const rowXml = values => "<Row>" + values.map(value =>
        "<Cell><Data ss:Type=\\"String\\">" +
        xmlEscape(typeof value === "object" && value !== null ? JSON.stringify(value) : value) +
        "</Data></Cell>"
      ).join("") + "</Row>";
      const body = [rowXml(headers), ...slice.map(row => rowXml(headers.map(header => row[header])))].join("");
      sheets.push("<Worksheet ss:Name=\"" + xmlEscape(sheetName) + "\"><Table>" + body + "</Table></Worksheet>");
    }
  }
  return '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    sheets.join("") + "</Workbook>";
}
