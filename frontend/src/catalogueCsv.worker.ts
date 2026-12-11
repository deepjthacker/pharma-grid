import { parseCatalogueCsv } from "./catalogueCsvParser";
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<File>) => void) | null;
  postMessage: (message: unknown) => void;
};
workerScope.onmessage = async (event: MessageEvent<File>) => {
  try {
    const source = await event.data.text();
    const rows = parseCatalogueCsv(source);
    workerScope.postMessage({ ok: true, rows });
  } catch (error) {
    workerScope.postMessage({ ok: false, error: error instanceof Error ? error.message : "Could not parse this CSV file." });
  }
};
export {};
