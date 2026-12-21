export type CataloguePdfMatrix = Array<Array<string | number | null | undefined>>;
export type CataloguePdfDocumentType = "bulk_stock" | "company_directory" | "product_catalogue" | "unknown";
export function hasTwoColumnProductHeader(row: Array<string | number | null | undefined>): boolean;
export function classifyDistributorPdfMatrix(matrix: CataloguePdfMatrix): CataloguePdfDocumentType;
export function normalizeBulkStockMatrix(matrix: CataloguePdfMatrix): string[][];
export function normalizeTwoColumnProductCatalogueMatrix(matrix: CataloguePdfMatrix): string[][];
