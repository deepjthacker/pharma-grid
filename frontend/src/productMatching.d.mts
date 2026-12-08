export type ProductIdentityInput={id?:string;name:string;companyId?:string|null;attributes?:{strengths?:string[];dosageForm?:string;releaseType?:string;composition?:string;productVariant?:string}};
export type ProductMatchLevel="exact_identity"|"verified_alias"|"possible_match"|"distinct_product"|"no_match"|"insufficient_context";
export type ProductMatchResult={level:ProductMatchLevel;confidence:number;reason:string;candidateId?:string;packDifference?:boolean};
export function normalizeProductText(value?:string):string;
export function parseProductIdentity(name?:string,supplied?:ProductIdentityInput["attributes"]):{original:string;normalized:string;baseName:string;strengths:string[];dosageForm:string|null;releaseType:string|null;composition:string|null;productVariant:string|null;pack:{unitsPerPack:number;quantity:number|null;unit:string|null;label:string}|null};
export function compareProducts(submitted:ProductIdentityInput,candidate:ProductIdentityInput,verifiedAliases?:Array<{productId:string;name:string;companyId?:string|null}>):ProductMatchResult;
export function findProductMatches(submitted:ProductIdentityInput,candidates:ProductIdentityInput[],aliases?:Array<{productId:string;name:string;companyId?:string|null}>,limit?:number):Array<{candidate:ProductIdentityInput;result:ProductMatchResult}>;
