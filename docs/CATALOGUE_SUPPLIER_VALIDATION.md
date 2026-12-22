# Supplier catalogue validation

Local validation, 22 December 2026. Original files were read only. No supplier records or document images are included in this repository.

| Source | Observation | Result |
| --- | --- | --- |
| Source A | 233 text pages, two-column layout | 13,821 parsed rows after positional fixes |
| Source B | 7 text pages, numbered single-column groups | 267 parsed rows, all 267 page/name pairs agreed with an independent coordinate extraction |
| Source C | First worksheet has an unheaded two-column product grid | 49 nonempty product cells normalized from columns A and E |
| Source D | 52 image-only pages | Local English OCR returned text on 52 pages, mean engine confidence 51.4/100. No verified structured product rows |

## Source A comparison

An independent PDF coordinate extraction produced 13,657 reference rows. Comparing normalized product name, page and side as multisets gave 13,655 shared rows, 166 additional parser rows and 2 reference-only rows. This corresponds to 98.80% approximate precision and 99.99% approximate recall against that heuristic reference. The reference itself is imperfect, including some pack text and headings, so these figures are not audited accuracy. Company and pack correctness remain unmeasured.

## Changes
- Preserve PDF text coordinates for two-column lists, exclude page footers and avoid treating pack cells as product rows.
- Recognize numbered single-column product lists and retain source-group headings for review.
- Normalize unheaded separated-column product grids in distributor catalogue imports, retaining source row and column.
- Offer local OCR text export for image-only PDFs in the validation panel. OCR confidence is a tool score and cannot establish product accuracy.

## Limits

The local PDF harness used PDF.js text extraction with the same grouping and parser logic as the browser. Source D OCR used Tesseract 7 with locally rendered images and an English model, at a different rendering scale from the browser. Its result is a text-recovery check. Photograph-based product identity and structured extraction require review. Source C normalization was checked on cells read from the workbook; browser XLSX intake still needs staging validation.

No independent labels for product-master identity were supplied. No paid AI calls were made. AI match precision, recall, actual provider cost and live worker throughput remain unmeasured. Run the staged pilot with reviewed labels before making launch claims.
