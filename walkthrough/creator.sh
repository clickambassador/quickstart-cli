#!/usr/bin/env bash
# The CLI as a creator, step by step. Reads and dry runs only, unless you pass --write.
#
#   ca login --audience creator      # once; or export CLICKAMBASSADOR_API_KEY=ca_cre_...
#   ./walkthrough/creator.sh         # changes nothing
#   ./walkthrough/creator.sh --write # really joins the best-paying open clipping campaign
#
# Nothing here requests a payout.
set -euo pipefail
WRITE=${1:-}
step() { printf '\n\033[1m== %s\033[0m\n$ %s\n' "$1" "$2"; }

step "Who am I?" "ca whoami"
ca whoami --jq .data.creator

step "The public marketplace needs no token at all" "ca public campaigns list"
ca public campaigns list --fields name,type,orgName

step "Search the marketplace: clipping campaigns I can join, best paid first" \
  "ca marketplace campaigns search --type clipping --available-only --sort highest_cpm --limit 5"
ca marketplace campaigns search --type clipping --available-only --sort highest_cpm --limit 5 \
  --fields id,name,orgName,platforms
PICK=$(ca marketplace campaigns search --type clipping --available-only --sort highest_cpm --limit 5 --jq '.data[].id' | head -1)

if [ -n "$PICK" ]; then
  step "Could I join? A dry run checks eligibility and changes nothing" "ca creator campaigns join $PICK --dry-run"
  ca creator campaigns join "$PICK" --dry-run --jq .data.status || echo "(cannot join: the answer above says why)"

  if [ "$WRITE" = "--write" ]; then
    step "Join for real" "ca creator campaigns join $PICK"
    ca creator campaigns join "$PICK" --jq .data.status
  fi
fi

step "The campaigns I am in (--jq picks one path out of the answer)" "ca creator campaigns list --jq '.data[].campaign.name'"
ca creator campaigns list --jq '.data[].campaign.name'

step "My social accounts (a publication is submitted from one of them)" "ca social-accounts list"
ca social-accounts list --fields id,platform,handle

step "What I have earned: the balance, then the ledger" "ca creator balance get; ca creator ledger list --limit 10"
ca creator balance get
ca creator ledger list --limit 10 --fields createdAt,status,netCents,currency,campaignName

[ "$WRITE" = "--write" ] || printf '\nRun again with --write to really join the first match.\n'
