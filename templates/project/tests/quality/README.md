# EQES project-level quality tests

Add project-specific journey definitions and deterministic fixtures here.
Every critical journey should specify:
- starting state and test data
- actions and expected outcomes
- error/empty/loading states
- desktop and mobile viewports where applicable
- evidence artifacts
- owner and severity if it fails

Avoid duplicating runner logic in this directory. Keep project-specific tests here and orchestration in EQES.
