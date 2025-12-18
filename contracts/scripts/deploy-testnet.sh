#!/bin/bash
# Deploy to testnet (Arbitrum Sepolia or RMC Testnet)

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

usage() {
    echo "Usage: $0 <network>"
    echo ""
    echo "Networks:"
    echo "  arbitrum-sepolia  Deploy to Arbitrum Sepolia testnet"
    echo "  rmc-testnet       Deploy to RMC testnet"
    echo ""
    echo "Example:"
    echo "  $0 arbitrum-sepolia"
    exit 1
}

if [ $# -ne 1 ]; then
    usage
fi

NETWORK=$1

# Check .env
if [ ! -f .env ]; then
    echo -e "${RED}Error: .env file not found${NC}"
    echo "Copy .env.example to .env and configure it"
    exit 1
fi

# Source .env
source .env

case $NETWORK in
    "arbitrum-sepolia")
        if [ -z "$ARBITRUM_SEPOLIA_RPC_URL" ]; then
            echo -e "${RED}Error: ARBITRUM_SEPOLIA_RPC_URL not set in .env${NC}"
            exit 1
        fi
        if [ -z "$PRIVATE_KEY" ]; then
            echo -e "${RED}Error: PRIVATE_KEY not set in .env${NC}"
            exit 1
        fi

        echo -e "${GREEN}Deploying to Arbitrum Sepolia...${NC}"
        "$SCRIPT_DIR/docker-run.sh" forge script script/DeployTestnet.s.sol:DeployArbitrumTestnet \
            --rpc-url "$ARBITRUM_SEPOLIA_RPC_URL" \
            --broadcast \
            -vvv
        ;;

    "rmc-testnet")
        if [ -z "$RMC_TESTNET_RPC_URL" ]; then
            echo -e "${RED}Error: RMC_TESTNET_RPC_URL not set in .env${NC}"
            exit 1
        fi
        if [ -z "$PRIVATE_KEY" ]; then
            echo -e "${RED}Error: PRIVATE_KEY not set in .env${NC}"
            exit 1
        fi

        echo -e "${GREEN}Deploying to RMC Testnet...${NC}"
        "$SCRIPT_DIR/docker-run.sh" forge script script/DeployTestnet.s.sol:DeployRMCTestnet \
            --rpc-url "$RMC_TESTNET_RPC_URL" \
            --broadcast \
            -vvv
        ;;

    *)
        echo -e "${RED}Unknown network: $NETWORK${NC}"
        usage
        ;;
esac

echo -e "${GREEN}Deployment complete!${NC}"
echo -e "${YELLOW}Don't forget to save the deployed addresses to .env${NC}"
