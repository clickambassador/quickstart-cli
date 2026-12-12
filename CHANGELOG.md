# Changelog

## 0.1.0 - 2026-12-12

First release, written against version 1.0.0 of the Click Ambassador API document and `@clickambassador/cli` 0.1.0.

- `walkthrough/business.sh` and `walkthrough/creator.sh`: the CLI for both sides, reads and dry runs unless `--write`.
- `campaigns/campaigns.yaml`: campaigns as code for `ca plan` and `ca apply`.
- `.github/workflows/campaigns.yml`: plan on pull requests, apply on merge, token from repository secrets.
- A mock API built from the OpenAPI document, and tests that run the real CLI against it.
