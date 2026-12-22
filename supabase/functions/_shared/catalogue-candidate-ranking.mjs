const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Selects the most relevant product-master candidates from a broad text search.
 * This is retrieval ranking only; it never decides product equivalence.
 */
export function rankCatalogueCandidates(candidates, productName, companyName, limit = 12) {
  const queryName = normalize(productName);
  const queryTokens = [...new Set(queryName.split(/\s+/).filter(token => token.length > 1))];
  const queryCompany = normalize(companyName);
  return (candidates || [])
    .map((candidate, index) => {
      const name = normalize(candidate?.product_name);
      const nameTokens = new Set(name.split(/\s+/).filter(Boolean));
      const overlap = queryTokens.filter(token => nameTokens.has(token)).length;
      const company = normalize(candidate?.company_name);
      const companyAligned = !!queryCompany && !!company && queryCompany === company;
      const score = (queryName && name.replace(/ /g, "") === queryName.replace(/ /g, "") ? 1000 : 0) +
        (queryTokens.length ? overlap / queryTokens.length * 100 : 0) +
        (companyAligned ? 250 : 0);
      return { candidate, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map(item => item.candidate);
}
