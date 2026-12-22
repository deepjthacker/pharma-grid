# Distributor subscription launch
## Proposed commercial model
Distributors opt into a ₹99 monthly subscription to Pharma Grid. This assumes the distributor pays Pharma Grid for access. Confirm whether ₹99 includes applicable taxes, which features are paid, and whether existing distributors receive a trial before launch. Distributor payouts are outside this proposal.

## Subscriber experience
1. Show the monthly price, applicable taxes, paid features, renewal terms and cancellation policy before checkout.
2. Let the distributor explicitly authorize recurring payment through the payment provider's supported methods.
3. Show payment and subscription status in the distributor dashboard. Grant paid access after confirmed activation.
4. Show the next billing date and provide a cancellation path. Define whether cancellation takes effect immediately or at the end of the paid period.
5. Explain failed renewals and offer a way to update payment details. Decide on a grace period before launch.

## Administration
Show subscription status, billing period, payment references and support history to authorized staff. Define refund handling and a process for reconciling provider records with subscription status. Do not treat a checkout return alone as confirmation of payment.

## Delivery milestones
- Confirm pricing, taxes, entitlement rules and cancellation/refund terms.
- Select a provider supporting Indian recurring payments and confirm merchant onboarding and fees.
- Implement subscription lifecycle and dashboard in staging using the provider's test environment.
- Test activation, renewal, failed payment, cancellation, duplicate notifications and reconciliation.
- Validate with a small consenting distributor pilot before enabling live billing.

## Catalogue engine readiness
- Verify the current feature branch and its automated checks.
- Validate actual supplier PDFs and scanned pages against reviewed expected rows.
- Measure extraction completeness, match precision and review rates using a representative labelled sample.
- Move long-running research into durable background jobs with progress, bounded retries and recovery after restarts.
- Keep uncertain results in administrator review. Track cost per processed row and time to completion.
- Run staging acceptance tests before applying production migrations or publishing data.

## Launch criteria
Record test results and unresolved defects. Confirm billing disclosures, support ownership, cancellation and refund handling. Obtain explicit approval for live billing and production rollout.
