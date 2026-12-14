# Click Ambassador quickstart: the CLI

[![CI](https://github.com/clickambassador/quickstart-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/clickambassador/quickstart-cli/actions/workflows/ci.yml)

[Click Ambassador](https://clickambassador.com) is a creator-distribution marketplace: businesses run clipping campaigns
(paid per verified view) and ambassador campaigns (paid per referral outcome); creators join, publish, earn and get
paid. [`ca`](https://www.npmjs.com/package/@clickambassador/cli) is its command line: every API operation is a command.
This repository walks through it for both sides, keeps campaigns in a file, and runs that file from GitHub Actions.

| File | What it is |
| --- | --- |
| [`walkthrough/business.sh`](walkthrough/business.sh) | The CLI as a business: who am I, campaigns, analytics, applicants, a dry-run publish, the plan. |
| [`walkthrough/creator.sh`](walkthrough/creator.sh) | The CLI as a creator: marketplace search, a dry-run join, my campaigns, balance and ledger. |
| [`campaigns/campaigns.yaml`](campaigns/campaigns.yaml) | Campaigns as code: what your campaigns should be. `ca plan` shows the difference, `ca apply` makes it so. |
| [`.github/workflows/campaigns.yml`](.github/workflows/campaigns.yml) | `ca plan` on pull requests, `ca apply` on merge, with a token from repository secrets. |

## What you need

- Node 20 or later, and bash for the walkthroughs.
- A token: `ca login` (approve in the browser, nothing to paste) or `CLICKAMBASSADOR_API_KEY`. An organization token
  (`ca_org_...`) for the business side, a personal creator token (`ca_cre_...`) for the creator side.
- Nothing for `ca ops`, `ca public campaigns list` and `npm test`.

## Install

```sh
npm install -g @clickambassador/cli      # installs `ca` and `clickambassador`
git clone https://github.com/clickambassador/quickstart-cli && cd quickstart-cli
ca ops | head                            # works right away, no token
```

## 60 seconds as a business

```sh
ca login                           # opens https://clickambassador.com/device; the token gets no money:write
./walkthrough/business.sh          # reads and dry runs: changes nothing
./walkthrough/business.sh --write  # also creates a draft campaign, dry-runs publishing it, archives it
```

The commands it runs, which you can type yourself:

```sh
ca whoami
ca campaigns list --all --fields id,name,status,budgetCents
ca analytics campaign get <id>                       # --csv for a spreadsheet
ca participations list --campaign <id> --status applied   # and --status pending_approval: both wait for you
ca participations approve <participation id>
ca campaigns publish <id> --dry-run                  # validates, changes nothing
```

## 60 seconds as a creator

```sh
ca login --audience creator
./walkthrough/creator.sh           # reads and a dry-run join: changes nothing
./walkthrough/creator.sh --write   # really joins the best-paying open clipping campaign
```

```sh
ca marketplace campaigns search --type clipping --available-only --sort highest_cpm
ca creator campaigns join <id> --dry-run             # checks eligibility, changes nothing
ca creator publications submit --campaign <id> --social-account <id> --url https://www.tiktok.com/@you/video/123 --dry-run
ca creator balance get
ca creator ledger list --limit 10
```

## Campaigns as code

[`campaigns/campaigns.yaml`](campaigns/campaigns.yaml) says what the campaigns should be:

```yaml
campaigns:
  - name: Summer clips          # matched by name among campaigns that have not ended, or by `id:`
    type: clipping
    platforms: [tiktok, youtube, instagram]
    budgetCents: 500000         # integer cents
    config: { cpmCents: 300, holdDays: 7 }
```

```sh
ca plan -f campaigns/campaigns.yaml          # what would change; changes nothing
ca apply -f campaigns/campaigns.yaml         # shows the plan, asks, then creates or updates
ca apply -f campaigns/campaigns.yaml --yes   # for scripts
```

```
+ Summer clips: create
    budgetCents: 500000
~ Refer a friend (3f2a8c1e-...): update
    budgetCents: 100000 -> 250000

Plan: 1 to create, 1 to update, 0 unchanged.
```

New campaigns start as drafts. Each change carries an Idempotency-Key derived from what it does, so running the same
apply again after a lost answer repeats nothing. Funding and publishing are not part of the file: they stay explicit
commands (`ca campaigns fund <id> --amount-cents 500000 --dry-run`, `ca campaigns publish <id>`).

## In GitHub Actions

[`.github/workflows/campaigns.yml`](.github/workflows/campaigns.yml) plans on every pull request that touches
`campaigns/` (the plan lands in the job summary) and applies on merge to `main`. To use it in your repository:

1. Copy `campaigns/` and `.github/workflows/campaigns.yml`.
2. Create an organization token with the scope `campaigns:write` and **without** `money:write`, so the workflow can
   create and update campaigns but can never fund one.
3. `gh secret set CLICKAMBASSADOR_API_KEY` and paste the token.

Without the secret (and on pull requests from forks, which never see secrets) the job says so and does nothing.

## For scripts and agents

- `ca` never prompts when stdin is not a terminal or `CI` is set; a destructive or money-moving command without
  `--yes` exits 11 instead.
- Output is a table in a terminal and JSON when piped. `--jq '.data[].id'` prints one path; `--fields a,b` keeps
  top-level fields of each item.
- A failure is one JSON line on stderr, `{"error":{"code","message","details","status","requestId"}}`, and an exit code
  by error: 3 unauthorized, 4 forbidden, 5 not found, 6 invalid, 7 conflict, 8 rate limited, 9 unsupported, 10 network.
- `ca doctor` checks reachability, the clock, the token, its scopes, the money limits and the rate limit.

## What is tested, and what is not

CI runs on every push with no token: it lints the scripts (shellcheck) and runs both walkthroughs, `ca plan` and `ca apply` with the real CLI against a mock API built from the
OpenAPI document ([`mock/server.mjs`](mock/server.mjs)), checking the requests each step sends (the operation, the
`dry_run` flag, the Idempotency-Key, that nothing moving money is called). Reads that need no token run against the live
API. The Actions workflow has only run its no-token path.
**No authenticated call has been run against production**: the commands are written from the CLI's help and the API
document, so your first run with a real token is the real end-to-end check. If something does not match, please open
an issue.

## How the API behaves

- **Auth.** A Bearer token in `CLICKAMBASSADOR_API_KEY`. An organization token (`ca_org_...`) acts as one member inside
  one organization and reaches the business operations; a personal creator token (`ca_cre_...`) acts as one creator.
  Create one at <https://clickambassador.com/developers>, or with `ca login` (device login, nothing to paste). Each
  operation needs a scope; give a token only the scopes the job needs. `CLICKAMBASSADOR_BASE_URL` points the client
  somewhere else (the mock in this repo, for one).
- **Errors.** `{ "error": { "code", "message", "details"? } }` with the codes `unauthorized` (401), `forbidden` (403),
  `not_found` (404), `conflict` (409), `invalid` (422, with a `details` entry per field), `rate_limited` (429),
  `unsupported` (501) and `internal` (5xx). The SDKs raise one typed error per code.
- **Pagination.** Lists answer `{ data, pagination }`. The SDK helpers walk every page; the CLI does with `--all`.
- **Idempotency.** Every mutating call carries an `Idempotency-Key` (the SDKs, the CLI and the MCP server generate one
  unless you pass yours). The first answer is replayed for 24 hours; the same key with a different request is a 409.
  Only reads and calls with a key are retried automatically.
- **Dry run.** Most business operations that change something take `dry_run` (`campaigns.create`, `campaigns.update`,
  `campaigns.publish`, `campaigns.fund`, `orders.place`, ...), and four creator ones: `creator.campaigns.join`,
  `creator.invitations.accept`, `creator.publications.submit`, `creator.payouts.request`.
  A dry run validates and answers as the real call would (HTTP 200, `X-Dry-Run: true`) and changes nothing.
- **Money safety.** Money is integer cents next to a currency, never a float. Operations that move money also need the
  `money:write` scope, which no token has unless you ask for it, and count against the token's optional daily spending
  cap. Nothing in this repository moves money unless you pass a flag that says so.
- **Rate limit.** 600 requests a minute per token, with `RateLimit-*` headers and a 429 with `Retry-After`.

## Versioning

This quickstart follows semver and is at 0.1.0. It was written against version 1.0.0 of the API document (206
operations); the snapshot is in [`openapi/openapi.json`](openapi/openapi.json), and a daily workflow opens a pull
request when the live document changes. Releases carry a source archive with a build-provenance attestation:

```sh
gh attestation verify quickstart-cli-0.1.0.tar.gz --repo clickambassador/quickstart-cli
```

## Links

- Developer docs: <https://clickambassador.com/developers> · API reference: <https://clickambassador.com/developers/api>
- OpenAPI document: <https://clickambassador.com/api/v1/openapi.json> · for agents: <https://clickambassador.com/llms.txt>
- SDKs, CLI and MCP server: <https://github.com/clickambassador>
- Security reports: security@clickambassador.com ([SECURITY.md](SECURITY.md)) · License: [MIT](LICENSE)
