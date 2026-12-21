export type CatalogueMasterCandidate = { product_name?: string | null; company_name?: string | null; [key: string]: unknown };
export function rankCatalogueCandidates<T extends CatalogueMasterCandidate>(candidates: T[], productName: string, companyName: string, limit?: number): T[];
