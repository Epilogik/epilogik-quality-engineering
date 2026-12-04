# Consumer certification matrix — 0.4.0
Generated from canonical repository discovery and matching Linux report/current/gate.env triplets. “This runtime” additionally matches executed runner and configuration hashes. Historical scopes are not final-candidate revalidation. A quick PASS is not regression certification.

| Checkout | Profile | Pin | Scope | Raw gate | Scoped finding | This runtime | Run ID |
|---|---|---|---|---|---|---|---|
| platform/epilogik-audit | api | 0.4.0 | regression | BLOCKED | BLOCKED | no; [unchanged path](reader-impact.json) | a1d0aea2-1e08-4312-9cd6-22f7fb29c148 |
| platform/epilogik-commerce | api | 0.4.0 | quick | FAIL | FAIL | no | 5730a339-28ef-462b-8170-92c540d3fbb7 |
| platform/epilogik-contracts | contracts | 0.4.0 | regression | PASS | PASS_REGRESSION | yes | 0fd57bc3-acb1-431b-b6de-613a34d05754 |
| platform/epilogik-identity | api | 0.4.0 | quick | FAIL | FAIL | no | 59edd13f-8109-4af7-b1d4-2a8c8bb45b49 |
| platform/epilogik-infra | infra | 0.4.0 | regression | PASS | PASS_REGRESSION | yes | 5e9e4a7b-e85e-46cc-879c-d80cfc2f2263 |
| platform/epilogik-integrations | api | 0.4.0 | quick | FAIL | FAIL | no | 25ef48f3-f8ea-4626-baab-e9c02867a8f0 |
| platform/epilogik-shared-workflows | workflows | 0.4.0 | regression | PASS | PASS_REGRESSION | yes | 3b597273-a6c1-4925-96a9-0230b2125725 |
| platform/epilogik-ui | library | 0.4.0 | regression | PASS | PASS_REGRESSION | no; [unchanged path](reader-impact.json) | 64c2e1ff-33dc-460a-b68e-db21aa5248db |
| platform/shared-dotnet | library | 0.4.0 | regression | PASS | PASS_REGRESSION; optional: integration FAIL | no; [unchanged path](reader-impact.json) | 04d013d3-ada5-47cd-bf9c-c0f228a79774 |
| products/ai/epilogik-ai | backend | 0.4.0 | regression | FAIL | FAIL | yes | ea24ebbe-5388-41a5-b0db-6fe0bae358b4 |
| products/crm/epilogik-crm | api | 0.4.0 | quick | FAIL | FAIL | no | 90dcd816-26ca-4b4f-9919-92e1e22c35d4 |
| products/finance/epilogik-finance | api | 0.4.0 | quick | FAIL | FAIL | no | b0d92136-a314-44c1-a926-2a40c8bf76ea |
| products/health/epilogik-health | api | 0.4.0 | quick | FAIL | FAIL | no | 7a3f4977-c64a-4b30-a52d-73206cfcecbb |
| products/lifeos/life-os-core | api | 0.4.0 | regression | PASS | PASS_REGRESSION | yes | 8a69d15f-9b93-4e30-a28a-7c5fe9570ddf |
| products/scheduleai/scheduleai-payments | api | 0.4.0 | quick | FAIL | FAIL | no | a37569e4-157e-465e-9d87-be0616ff9705 |
| products/scheduleai/scheduleai-platform | api | 0.4.0 | quick | FAIL | FAIL | no | 6043ed07-67e9-4676-9166-7851794f6e99 |
| products/web/epilogik-web | full-stack | 0.4.0 | regression | FAIL | FAIL; optional: security FAIL | yes | 6daf9ca1-2ac4-48d2-be82-549143bb90d7 |

19 checkouts = 17 consumers + 2 other checkouts. 17 evaluated = 6 regression PASS + 0 quick PASS + 0 release PASS + 0 feature PASS + 10 FAIL + 1 BLOCKED. 0 unexecuted; 0 unusable. 6 match this candidate's runtime and config.
