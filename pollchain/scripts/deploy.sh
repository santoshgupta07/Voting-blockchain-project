#!/usr/bin/env bash
# Deploy PollChain to Stellar Testnet using the Stellar CLI.
#
# Soroban has no Hardhat/Ethers equivalent config file — the `stellar`
# CLI (https://developers.stellar.org/docs/tools/cli) plays that role.
# This script is the direct analogue of a Hardhat deploy script: it builds
# the contract, deploys it, and prints the contract ID you'll paste into
# the frontend's .env file.
#
# Prereqs (never hardcode secrets — this mirrors the "env vars, not
# hardcoded private key" requirement from the original spec):
#   1. Install the CLI:      cargo install --locked stellar-cli
#   2. Add the wasm target:  rustup target add wasm32-unknown-unknown
#   3. Create/fund an identity for deploying (this is your "deployer key"):
#        stellar keys generate deployer --network testnet --fund
#      This creates a local, named key — nothing is printed to shell
#      history or committed to the repo.
#
# Usage:
#   ./scripts/deploy.sh

set -euo pipefail

NETWORK="testnet"
DEPLOYER_IDENTITY="${DEPLOYER_IDENTITY:-deployer}"
CONTRACT_DIR="contracts/pollchain"
WASM_PATH="target/wasm32-unknown-unknown/release/pollchain.wasm"

echo "==> Building contract (release profile, optimized wasm)..."
(cd "$CONTRACT_DIR" && stellar contract build)

echo "==> Optimizing wasm (reduces size/storage-footprint cost)..."
stellar contract optimize --wasm "$WASM_PATH" || true # optional, skips gracefully if plugin absent

echo "==> Deploying to $NETWORK using identity '$DEPLOYER_IDENTITY'..."
CONTRACT_ID=$(stellar contract deploy \
  --wasm "$WASM_PATH" \
  --source "$DEPLOYER_IDENTITY" \
  --network "$NETWORK")

echo ""
echo "==================================================="
echo " Deployed! Contract ID:"
echo " $CONTRACT_ID"
echo "==================================================="
echo ""
echo "Next steps:"
echo "  1. Put this in frontend/.env as VITE_POLLCHAIN_CONTRACT_ID=$CONTRACT_ID"
echo "  2. (Recommended) Generate typed TS bindings instead of the manual"
echo "     wrapper in src/lib/contract.ts:"
echo "       stellar contract bindings typescript \\"
echo "         --network $NETWORK \\"
echo "         --contract-id $CONTRACT_ID \\"
echo "         --output-dir frontend/src/contracts/pollchain_client"
echo "  3. cd frontend && npm install && npm run dev"
