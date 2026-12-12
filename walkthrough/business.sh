#!/usr/bin/env bash
# The CLI as a business, step by step. Reads and dry runs only, unless you pass --write.
#
#   ca login                          # once: approve in the browser; or export CLICKAMBASSADOR_API_KEY=ca_org_...
#   ./walkthrough/business.sh         # changes nothing
#   ./walkthrough/business.sh --write # also creates a draft campaign, dry-runs publishing it, archives it
#
# Nothing here publishes or funds a campaign.
set -euo pipefail
WRITE=${1:-}
step() { printf '\n\033[1m== %s\033[0m\n$ %s\n' "$1" "$2"; }

step "Who am I, and what may this token do?" "ca whoami"
ca whoami --jq .data.organization
ca whoami --jq .data.scopes

step "Is everything in order? (reachability, clock, token, scopes, money limits, rate limit)" "ca doctor"
ca doctor

step "Which operations can a business call? (206 in all; here the ones about campaigns)" "ca ops campaigns --audience business"
ca ops campaigns --audience business --jq '.data[].id' | head -20

step "My campaigns, every page" "ca campaigns list --all --fields id,name,status,budgetCents"
ca campaigns list --all --fields id,name,status,budgetCents
FIRST=$(ca campaigns list --jq '.data[].id' | head -1)

if [ -n "$FIRST" ]; then
  step "One campaign in full" "ca campaigns get $FIRST"
  ca campaigns get "$FIRST" --jq .data.campaign.name

  step "Its analytics; add --csv for a spreadsheet" "ca analytics campaign get $FIRST"
  ca analytics campaign get "$FIRST"

  # A creator waits in one of two states: "applied" (the campaign takes applications) or "pending_approval"
  # (a public campaign that requires approval). The list filters by one status at a time.
  step "Who is waiting for my answer? (--jq picks one path out of the answer)" \
    "ca participations list --campaign $FIRST --status applied --jq '.data[].creator'"
  ca participations list --campaign "$FIRST" --status applied --jq '.data[].creator'
  ca participations list --campaign "$FIRST" --status pending_approval --jq '.data[].creator'
  echo "approve one with: ca participations approve <participation id>"

  step "Could it be published? A dry run validates and changes nothing" "ca campaigns publish $FIRST --dry-run"
  ca campaigns publish "$FIRST" --dry-run --jq .data.status || echo "(not ready: the answer above says why)"
fi

step "What would the campaign file change?" "ca plan -f campaigns/campaigns.yaml"
ca plan -f campaigns/campaigns.yaml --table

if [ "$WRITE" = "--write" ]; then
  step "Create a draft (invisible to creators, moves no money)" "ca campaigns create --name ... --type clipping --budget-cents 50000"
  ID=$(ca campaigns create --name "CLI quickstart (draft)" --type clipping --platforms tiktok,youtube \
    --budget-cents 50000 --currency USD --jq .data.id)
  echo "created $ID"

  step "Dry-run publishing the draft" "ca campaigns publish $ID --dry-run"
  ca campaigns publish "$ID" --dry-run --jq .data.status || echo "(not ready: the answer above says why)"

  step "Archive it again" "ca campaigns archive $ID --yes"
  ca campaigns archive "$ID" --yes --jq .data.status
else
  printf '\nRun again with --write to create a draft campaign, dry-run publishing it and archive it.\n'
fi
