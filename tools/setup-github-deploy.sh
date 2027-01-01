#!/usr/bin/env bash
# One-time setup so .github/workflows/deploy.yml can put main live on the `tickwise` web app.
#
# Creates an Azure app registration "tickwise-github-deploy" that may ONLY deploy to the tickwise web app
# (Website Contributor on that one app), trusts GitHub's sign-in token for this repository's "production"
# environment (no password or secret is created), and stores the three ids as repository secrets.
#
# Run it where `az` is signed in: the Mac, or Azure Cloud Shell (portal.azure.com > the >_ icon, works on a phone).
# If `gh` isn't signed in there, the script prints the three values to paste under
# GitHub > Settings > Secrets and variables > Actions > New repository secret.
# Safe to run again: it reuses what already exists.
set -euo pipefail

REPO="abrahamjoussef/lists"
RG="rg-sharedlists"
APP="tickwise"
NAME="tickwise-github-deploy"

SUB=$(az account show --query id -o tsv)
TENANT=$(az account show --query tenantId -o tsv)
SCOPE=$(az webapp show -g "$RG" -n "$APP" --query id -o tsv)

CLIENT_ID=$(az ad app list --display-name "$NAME" --query "[0].appId" -o tsv)
if [ -z "$CLIENT_ID" ]; then
  CLIENT_ID=$(az ad app create --display-name "$NAME" --query appId -o tsv)
  echo "Created app registration $NAME"
fi
az ad sp show --id "$CLIENT_ID" >/dev/null 2>&1 || az ad sp create --id "$CLIENT_ID" >/dev/null

if ! az ad app federated-credential list --id "$CLIENT_ID" --query "[?name=='github-production']" -o tsv | grep -q .; then
  az ad app federated-credential create --id "$CLIENT_ID" --parameters "{
    \"name\": \"github-production\",
    \"issuer\": \"https://token.actions.githubusercontent.com\",
    \"subject\": \"repo:$REPO:environment:production\",
    \"audiences\": [\"api://AzureADTokenExchange\"]
  }" >/dev/null
  echo "GitHub's production environment may now sign in as $NAME"
fi

# a new service principal can take a few seconds to be visible to role assignment
for i in 1 2 3 4 5 6; do
  az role assignment create --assignee "$CLIENT_ID" --role "Website Contributor" --scope "$SCOPE" >/dev/null 2>&1 && break
  sleep 10
done
echo "$NAME may deploy to $APP (and nothing else)"

if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  gh secret set AZURE_CLIENT_ID -R "$REPO" -b "$CLIENT_ID"
  gh secret set AZURE_TENANT_ID -R "$REPO" -b "$TENANT"
  gh secret set AZURE_SUBSCRIPTION_ID -R "$REPO" -b "$SUB"
  echo "Saved the three repository secrets. Done."
else
  echo
  echo "Add these as repository secrets in GitHub (Settings > Secrets and variables > Actions):"
  echo "  AZURE_CLIENT_ID        $CLIENT_ID"
  echo "  AZURE_TENANT_ID        $TENANT"
  echo "  AZURE_SUBSCRIPTION_ID  $SUB"
fi
