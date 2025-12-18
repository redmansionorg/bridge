#!/bin/bash
# Deploy to local Anvil node

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Anvil default private key (first account)
export PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80

echo "Deploying to local Anvil node..."
"$SCRIPT_DIR/docker-run.sh" forge script script/DeployTestnet.s.sol:DeployArbitrumTestnet \
    --rpc-url http://anvil:8545 \
    --broadcast \
    -vvv
