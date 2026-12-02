# Pharma Grid — Product, UX and Implementation Specification

Version: 1.0  
Date: 2 December 2026  
Status: Approved product direction for design phase

## 1. Product definition

Pharma Grid is a public pharmaceutical distribution discovery network. Retailers and pharmacy professionals can search for companies, divisions, brands, products and distributors, then identify the distributor serving a selected city.

The platform has three distinct experiences:
1. Public directory for retailers and visitors.
2. Distributor portal for approved distributors to maintain their own business and distributorship submissions.
3. Admin control centre for identity approval, master-data governance, verification, dispute resolution and platform operations.

The current website is a design prototype. It is not connected to live data, authentication, uploads or approval processing.

## 2. Approved operating policies

| Policy | Decision |
|---|---|
| Distributor registration | Open application; admin approval required before portal access as an approved distributor |
| Distributor listing changes | Submitted changes require admin review before public publication |
| Territory management | City-based selection for the initial release |
| Retailer access | Public directory browsing and searching; no retailer account required |

Account approval and listing approval are separate decisions. An approved distributor does not gain permission to publish distributorship changes directly.

## 3. Product principles

- Search first: the public visitor should reach a useful result with minimal steps.
- Mobile first: primary public and distributor workflows must work well on pharmacy-counter phones.
- One canonical master record: companies, divisions, brands, products and cities must not be recreated for every distributor.
- Distributor-managed relationships: distributors submit and maintain their own handling claims.
- Admin-governed publication: submitted claims remain private until reviewed and approved.
- Transparent provenance: retain submitter, timestamps, status, reviewer and decision history.
- No false verification: only approved records receive a verified/public state.
- No KPC production changes: KutchPharmaConnect remains untouched; its backup is a reference for future architecture only.

## 4. Public website information architecture

### Primary navigation
- Home
- Companies
- Divisions & Brands
- Distributors
- Products
- About
- Distributor Login / Register

### Homepage
1. Clear search headline and short explanation.
2. Search input supporting company, division, brand, product and distributor.
3. City selector.
4. Search button and recent/popular search examples only when supported by real data.
5. Browse entry points for Companies, Distributors, Divisions & Brands and Products.
6. Explanation of verification and how the network works.
7. Distributor registration call-to-action.
8. Footer with contact, policies and correction/report link.

### Search behaviour
- Search across canonical names and approved aliases.
- Filter by city.
- Show the entity type clearly.
- Do not present an unapproved distributorship as confirmed.
- If multiple distributors serve a city, show each approved result with the relevant company/division/brand scope.
- If no result exists, offer a correction or missing-record report.
- Search results should explain why a distributor is shown (company, division, brand or product relationship).

### Public profile pages
- Company: canonical name, parent/ownership context where appropriate, divisions, brands and approved distributor coverage by city.
- Division: parent company, brands/products where available, and approved distributors by city.
- Brand: canonical brand, owning company/division and approved distributor coverage.
- Product: product name, strength, dosage form and pack size where available; linked company/division/brand; approved distributors by selected city.
- Distributor: public business name, approved contact channels, service cities and approved company/division/brand coverage.

Public pages must not expose private contact details, identity documents, pending submissions, reviewer notes or internal audit information.

## 5. Distributor portal information architecture

### Registration and onboarding
1. Applicant submits business name, legal name if applicable, contact person, mobile, email, address and city.
2. Applicant verifies control of their contact channel through a suitable OTP/email verification mechanism.
3. Application status is Pending Admin Review.
4. Admin reviews the application and supporting evidence.
5. Admin approves, rejects or requests clarification.
6. Only an approved account can manage distributor submissions.
7. Account approval does not automatically verify every claimed company relationship.

### Portal navigation
- Dashboard
- Business Profile
- Companies I Handle
- Divisions & Brands
- Products I Supply
- Service Cities
- Submitted Changes
- Notifications
- Account & Security

### Distributor dashboard
Show only meaningful account-specific information:
- Profile verification state
- Approved company relationships
- Pending submissions
- Rejected/requested-clarification submissions
- Selected service cities
- Recent decisions and required actions

Do not display fabricated KPI values. Empty states should explain the next action.

### Managing a distributorship
1. Distributor searches the existing company master.
2. Distributor selects a company.
3. Distributor specifies scope: entire company, selected division, selected brand, or selected products.
4. Distributor selects one or more service cities.
5. Distributor supplies evidence or an explanatory note when required by policy.
6. Distributor previews and submits the claim.
7. Submission becomes Pending Review and is not public.
8. Admin approves, rejects or requests clarification.
9. Approved relationship is published with scope, city and verification metadata.

Distributors must not edit canonical company, division, brand or product master records. They may request a new record or correction, which enters an admin-controlled review queue.

### Change and removal requests
- Contact/profile edits are submitted for review under the approved policy.
- Changes to handling scope or service cities require review.
- Discontinuation requests should deactivate a relationship after review, preserving history.
- Do not hard-delete a previously published relationship when an auditable inactive/revoked state is appropriate.

## 6. Admin control centre

### Navigation
- Overview
- Distributor Applications
- Distributor Directory
- Companies & Divisions
- Brands & Products
- Distributorship Review
- City & Territory Management
- Retailer Corrections
- Data Imports
- Audit Log
- Analytics
- Settings

### Review queues
Separate queues should exist for:
1. New distributor account applications.
2. New distributorship claims.
3. Changes to existing claims.
4. New company/division/brand/product requests.
5. Retailer correction reports.
6. Bulk-import exceptions and duplicate candidates.

Each review detail should show submitted values, current canonical record, supporting evidence, conflicting claims, submitter, timestamps and full decision history.

Admin actions: Approve, Reject with reason, Request clarification, Merge/link to existing master record, or Escalate.

### Conflict handling
If two distributors claim overlapping company/division/brand coverage in the same city, flag the overlap. Do not silently replace the existing approved relationship or automatically verify both. Admin resolves the conflict based on evidence and records the decision.

The product must support legitimate multiple distributors in the same city where the actual scope differs or where admin has confirmed coexistence.

### Admin roles
Initial release: one super-admin role. Later, introduce granular roles such as reviewer, data steward and support operator. Apply least-privilege access.

## 7. Core data model direction

The final schema will be validated against the separate Pharma Grid Supabase project before implementation. Proposed logical entities:

- profiles / user accounts
- distributor_profiles
- distributor_applications
- companies
- company_relationships / parent-child relationships
- divisions
- brands
- products
- cities
- distributorships
- distributorship_submission_versions
- correction_reports
- verification_evidence
- review_decisions
- audit_events
- import_batches
- import_rows / import_exceptions
- search_aliases

A distributorship relationship should capture:
- distributor_id
- entity scope and entity_id (company, division, brand or product)
- city_id
- status (pending, approved/active, rejected, inactive/revoked)
- verification status and evidence references
- submitted_by, reviewed_by, submitted_at, reviewed_at
- decision reason and version history

Use explicit typed relationship tables or a validated polymorphic model; do not use loosely coupled text fields as the only relationship key. The exact relational implementation will be selected during schema design.

City records should be canonical master data, not free-text city names. Start with Gujarat city/district coverage while keeping the schema capable of later India-wide expansion.

## 8. Permissions and publication rules

| Capability | Public visitor | Applicant | Approved distributor | Admin |
|---|---:|---:|---:|---:|
| Search public directory | Yes | Yes | Yes | Yes |
| View approved public profiles | Yes | Yes | Yes | Yes |
| Submit distributor application | Yes | Yes | Not required | Yes |
| Access distributor portal | No | Pending/status-only | Own account | Yes |
| Submit own profile changes | No | No | Yes | Yes |
| Submit own handling claims | No | No | Yes | Yes |
| Edit canonical master records | No | No | No | Yes |
| Approve/reject submissions | No | No | No | Yes |
| View internal evidence/audit data | No | Own permitted submission status | Own permitted records only | Yes |

Enforce permissions on the server/database, not only by hiding buttons in the interface. Every distributor query must be scoped to the authenticated distributor account. Admin-only actions must be protected by server-side role checks and database policies.

## 9. Design system

- Public: white/off-white canvas, navy typography, teal actions, restrained shadows and clear cards.
- Distributor portal: light operational workspace with simple forms, progress states and clear submission history.
- Admin: navy command-centre navigation with light content workspace; teal for positive actions and neutral status colours.
- Analytics: restrained teal visualisations; never invent metrics.
- Rounded geometry: approximately 12–16px.
- Clear typography hierarchy, accessible contrast, visible focus states and large mobile touch targets.
- Use the selected official Pharma Grid logo asset, Pharma Grid.png, without stretching or forced cropping.
- Avoid overloading the public homepage with administrative features.

## 10. Implementation phases and acceptance criteria

### Phase 1 — UX and prototype redesign (current priority)
Deliver:
- Revised public homepage and search experience.
- Public company, division, brand, product and distributor profile templates.
- Distributor registration and pending-approval screens.
- Distributor portal dashboard and core navigation.
- Distributor claim/change submission flow and status history.
- Admin application and distributorship review screens.
- Responsive layouts and coherent empty/loading/error states.

Acceptance:
- A user can understand how to search and find a distributor without instructions.
- A distributor can understand how to apply, manage their own information and submit changes.
- Admin can understand the difference between account approval and listing approval.
- Every screen clearly labels sample/demo data until live services exist.
- No current prototype action falsely implies that data was saved or published.

### Phase 2 — Data architecture
- Review the KPC backup and available schema documentation as reference only.
- Design the independent Pharma Grid schema.
- Define constraints, indexes, foreign keys, audit history and row-level security.
- Validate company/division/brand/product scope and city-based relationships.
- No KPC migration or production modifications.

### Phase 3 — Authentication and account approval
- Separate admin and distributor roles.
- Distributor registration, contact verification and application review.
- Secure sessions, password reset and account lifecycle.
- Server-side authorization and row-level security tests.

### Phase 4 — Distributor self-service
- Business profile management.
- Company/division/brand/product claims.
- City selection.
- Submission tracking, clarification and resubmission.
- Notifications and audit history.

### Phase 5 — Public directory
- Canonical search and aliases.
- City filters.
- Public profile pages.
- Approved relationship display.
- Correction/missing-record reporting.

### Phase 6 — Admin governance and imports
- Review queues and conflict detection.
- Master-data maintenance.
- CSV/XLSX import staging, duplicate review and preview.
- PDF extraction only as a staged assisted workflow, never auto-publish.
- Analytics based on real usage.

### Phase 7 — QA and controlled launch
- Role/permission tests.
- Cross-distributor data isolation tests.
- Mobile and browser testing.
- Search relevance and zero-result testing.
- Backup/restore and operational monitoring.
- Controlled launch before any separately approved data migration.

## 11. Explicitly out of scope for the current design phase

- Connecting to KutchPharmaConnect production.
- Migrating KPC data.
- Creating or modifying the Pharma Grid production database before UX and schema approval.
- Real login, OTP, uploads or email delivery in the static prototype.
- Publicly displaying sample records as verified data.
- Distributor self-approval or direct publication of their own claims.

## 12. Immediate build sequence

1. Redesign the public navigation and search flow.
2. Add a distributor application and login entry point.
3. Build distributor portal screens and submission-state views.
4. Rework admin navigation around separate application and listing review queues.
5. Add public profile templates and clear verified/pending display rules.
6. Review the complete prototype on desktop and mobile.
7. Only then move to the independent database and authentication design.
