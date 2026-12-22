# Catalogue pilot baseline

Measured 22 December 2026 using read-only aggregates in the connected Pharma Grid project. No records were changed and no paid AI requests were made.

## Observed data

The project contains 6,541 staged rows in one template-labelled CSV session and 72,857 published master products. All staged rows have a product name. None has a populated company name, pack size or composition. There are 205 recorded decisions.

The existing staged status counts are 202 exact matches (3.09%), 2,491 possible matches (38.08%) and 3,848 unmatched (58.83%). These are stored statuses, not independently verified accuracy results.

## Name-candidate coverage

A separate comparison normalized product names by trimming, lowercasing and removing non-alphanumeric characters. It found 296 rows (4.53%) with one matching published master name, 3 (0.05%) with multiple matching names, and 6,242 (95.43%) with no matching name.

A unique name is only a candidate. This comparison does not verify strength, manufacturer, formulation, pack or clinical identity. It is not AI precision or recall and does not reproduce the full candidate-ranking pipeline.

Reproduce the count with

```sql
with master as (
  select lower(regexp_replace(trim(name),'[^[:alnum:]]+','','g')) as key,count(*) as n
  from public.products where is_published group by 1
), staged as (
  select lower(regexp_replace(trim(product_name),'[^[:alnum:]]+','','g')) as key
  from public.distributor_catalogue_import_rows
)
select count(*) as staged_rows,
  count(*) filter(where s.key<>'' and m.n=1) as unique_name_candidates,
  count(*) filter(where s.key<>'' and m.n>1) as ambiguous_name_candidates,
  count(*) filter(where s.key='' or m.n is null) as no_name_candidate
from staged s left join master m on m.key=s.key;
```

## Remaining measurements

The connected project had neither the catalogue AI research history table nor the new background jobs table at measurement time. The draft migration and worker were therefore not running there. No measured AI accuracy, per-row spend, OCR accuracy or live background throughput is available.

To complete the pilot, use original supplier PDFs and independently labelled expected rows. Run the draft worker in staging with a small approved batch, compare predictions with labels, record token usage and actual provider charges, and test browser closure and lease recovery. Report the sample size, exact-match precision and recall, extraction precision and recall, review rate, pricing coverage and cost per saved result. Record failures and repeated provider calls separately.
