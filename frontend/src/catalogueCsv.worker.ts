import { parseCatalogueCsv } from "./catalogueCsvParser";
self.onmessage = async (event: MessageEvent<File>) => {
  try {
    const source = await event.data.text();
    const rows = parseCatalogueCsv(source);
    self.postMessage({ ok: true, rows });
  } catch (error) {
    self.postMessage({ ok: false, error: error instanceof Error ? error.message : "Could not parse this CSV file." });
  }
};
export {};
