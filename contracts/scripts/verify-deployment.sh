#!/bin/bash
# Verify deployment permissions and configuration
# Run this after deploying contracts to ensure all permissions are correctly set

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_DIR"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Role hashes (keccak256)
RELAYER_ROLE="0x8f361d49230dc1bee2edc2e1c62e61c28834ea0e563ca2bb58e8d684e5494789"
ALLOCATOR_ROLE="0xb09aa5aeb3702cfd50b6b62bc4532604938f21248a27a1d5ca736082b6819cc1"
ADMIN_ROLE="0xa49807205ce4d355092ef5a8a18f56e8913cf4a201fbe287825b095693c21775"
DEFAULT_ADMIN_ROLE="0x0000000000000000000000000000000000000000000000000000000000000000"

usage() {
    echo "Usage: $0 <network>"
    echo ""
    echo "Networks:"
    echo "  arbitrum-sepolia  Verify Arbitrum Sepolia deployment"
    echo "  rmc-testnet       Verify RMC testnet deployment"
    echo ""
    echo "Required environment variables in .env:"
    echo "  VAULT_ADDRESS, A_ROUND_VESTING_ADDRESS, B_ROUND_VESTING_ADDRESS"
    echo "  CROWD_DEPOSIT_ADDRESS, USDR_ADDRESS, RELAYER_ADDRESS"
    echo ""
    exit 1
}

if [ $# -ne 1 ]; then
    usage
fi

NETWORK=$1

# Check .env
if [ ! -f .env ]; then
    echo -e "${RED}Error: .env file not found${NC}"
    exit 1
fi

source .env

# Set RPC URL based on network
case $NETWORK in
    "arbitrum-sepolia")
        RPC_URL="$ARBITRUM_SEPOLIA_RPC_URL"
        CHAIN_NAME="Arbitrum Sepolia"
        ;;
    "rmc-testnet")
        RPC_URL="$RMC_TESTNET_RPC_URL"
        CHAIN_NAME="RMC Testnet"
        ;;
    *)
        echo -e "${RED}Unknown network: $NETWORK${NC}"
        usage
        ;;
esac

if [ -z "$RPC_URL" ]; then
    echo -e "${RED}Error: RPC URL not set for $NETWORK${NC}"
    exit 1
fi

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  Deployment Verification: $CHAIN_NAME${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

ERRORS=0
WARNINGS=0

check_role() {
    local contract_name=$1
    local contract_addr=$2
    local role_name=$3
    local role_hash=$4
    local account=$5
    local account_name=$6

    if [ -z "$contract_addr" ]; then
        echo -e "  ${YELLOW}⚠ $contract_name address not set, skipping${NC}"
        ((WARNINGS++))
        return
    fi

    result=$(cast call "$contract_addr" "hasRole(bytes32,address)(bool)" "$role_hash" "$account" --rpc-url "$RPC_URL" 2>/dev/null || echo "error")

    if [ "$result" == "true" ]; then
        echo -e "  ${GREEN}✓ $account_name has $role_name on $contract_name${NC}"
    elif [ "$result" == "error" ]; then
        echo -e "  ${YELLOW}⚠ Could not check $role_name on $contract_name (contract may not exist)${NC}"
        ((WARNINGS++))
    else
        echo -e "  ${RED}✗ $account_name MISSING $role_name on $contract_name${NC}"
        echo -e "    ${YELLOW}Fix: cast send $contract_addr \"grantRole(bytes32,address)\" $role_hash $account --rpc-url \$RPC_URL --private-key \$PRIVATE_KEY${NC}"
        ((ERRORS++))
    fi
}

check_allocator() {
    local vesting_name=$1
    local vesting_addr=$2
    local expected_allocator=$3

    if [ -z "$vesting_addr" ]; then
        echo -e "  ${YELLOW}⚠ $vesting_name address not set, skipping${NC}"
        ((WARNINGS++))
        return
    fi

    result=$(cast call "$vesting_addr" "allocator()(address)" --rpc-url "$RPC_URL" 2>/dev/null || echo "error")

    if [ "$result" == "error" ]; then
        echo -e "  ${YELLOW}⚠ Could not check allocator on $vesting_name${NC}"
        ((WARNINGS++))
    elif [ "${result,,}" == "${expected_allocator,,}" ]; then
        echo -e "  ${GREEN}✓ $vesting_name allocator correctly set to CrowdDeposit${NC}"
    else
        echo -e "  ${RED}✗ $vesting_name allocator is $result, expected $expected_allocator${NC}"
        echo -e "    ${YELLOW}Fix: cast send $vesting_addr \"setAllocator(address)\" $expected_allocator --rpc-url \$RPC_URL --private-key \$PRIVATE_KEY${NC}"
        ((ERRORS++))
    fi
}

check_relayer() {
    local contract_name=$1
    local contract_addr=$2
    local relayer_addr=$3

    if [ -z "$contract_addr" ]; then
        echo -e "  ${YELLOW}⚠ $contract_name address not set, skipping${NC}"
        ((WARNINGS++))
        return
    fi

    result=$(cast call "$contract_addr" "isRelayer(address)(bool)" "$relayer_addr" --rpc-url "$RPC_URL" 2>/dev/null || echo "error")

    if [ "$result" == "true" ]; then
        echo -e "  ${GREEN}✓ Relayer is authorized on $contract_name${NC}"
    elif [ "$result" == "error" ]; then
        echo -e "  ${YELLOW}⚠ Could not check relayer on $contract_name${NC}"
        ((WARNINGS++))
    else
        echo -e "  ${RED}✗ Relayer NOT authorized on $contract_name${NC}"
        echo -e "    ${YELLOW}Fix: cast send $contract_addr \"addRelayer(address)\" $relayer_addr --rpc-url \$RPC_URL --private-key \$PRIVATE_KEY${NC}"
        ((ERRORS++))
    fi
}

# ==========================================
# ARBITRUM CHECKS
# ==========================================
if [ "$NETWORK" == "arbitrum-sepolia" ]; then
    echo -e "${BLUE}[1/4] Checking ArbUsdcVault Permissions${NC}"
    if [ -n "$VAULT_ADDRESS" ] && [ -n "$RELAYER_ADDRESS" ]; then
        check_relayer "ArbUsdcVault" "$VAULT_ADDRESS" "$RELAYER_ADDRESS"
    else
        echo -e "  ${YELLOW}⚠ VAULT_ADDRESS or RELAYER_ADDRESS not set${NC}"
        ((WARNINGS++))
    fi
    echo ""

    echo -e "${BLUE}[2/4] Checking A Round Vesting Permissions${NC}"
    if [ -n "$A_ROUND_VESTING_ADDRESS" ]; then
        check_allocator "A Round Vesting" "$A_ROUND_VESTING_ADDRESS" "$CROWD_DEPOSIT_ADDRESS"
        check_role "A Round Vesting" "$A_ROUND_VESTING_ADDRESS" "ALLOCATOR_ROLE" "$ALLOCATOR_ROLE" "$CROWD_DEPOSIT_ADDRESS" "CrowdDeposit"
    else
        echo -e "  ${YELLOW}⚠ A_ROUND_VESTING_ADDRESS not set${NC}"
        ((WARNINGS++))
    fi
    echo ""

    echo -e "${BLUE}[3/4] Checking B Round Vesting Permissions${NC}"
    if [ -n "$B_ROUND_VESTING_ADDRESS" ]; then
        check_allocator "B Round Vesting" "$B_ROUND_VESTING_ADDRESS" "$CROWD_DEPOSIT_ADDRESS"
        check_role "B Round Vesting" "$B_ROUND_VESTING_ADDRESS" "ALLOCATOR_ROLE" "$ALLOCATOR_ROLE" "$CROWD_DEPOSIT_ADDRESS" "CrowdDeposit"
    else
        echo -e "  ${YELLOW}⚠ B_ROUND_VESTING_ADDRESS not set${NC}"
        ((WARNINGS++))
    fi
    echo ""

    echo -e "${BLUE}[4/4] Checking CrowdDeposit Configuration${NC}"
    if [ -n "$CROWD_DEPOSIT_ADDRESS" ]; then
        investor_vesting=$(cast call "$CROWD_DEPOSIT_ADDRESS" "investorVesting()(address)" --rpc-url "$RPC_URL" 2>/dev/null || echo "error")
        if [ "$investor_vesting" != "error" ] && [ "$investor_vesting" != "0x0000000000000000000000000000000000000000" ]; then
            echo -e "  ${GREEN}✓ CrowdDeposit.investorVesting is set to $investor_vesting${NC}"
        else
            echo -e "  ${RED}✗ CrowdDeposit.investorVesting is not set${NC}"
            echo -e "    ${YELLOW}Fix: cast send $CROWD_DEPOSIT_ADDRESS \"setInvestorVesting(address)\" \$A_ROUND_VESTING_ADDRESS --rpc-url \$RPC_URL --private-key \$PRIVATE_KEY${NC}"
            ((ERRORS++))
        fi
    else
        echo -e "  ${YELLOW}⚠ CROWD_DEPOSIT_ADDRESS not set${NC}"
        ((WARNINGS++))
    fi
fi

# ==========================================
# RMC CHECKS
# ==========================================
if [ "$NETWORK" == "rmc-testnet" ]; then
    echo -e "${BLUE}[1/2] Checking USDR Relayer${NC}"
    if [ -n "$USDR_ADDRESS" ] && [ -n "$RELAYER_ADDRESS" ]; then
        check_relayer "USDR" "$USDR_ADDRESS" "$RELAYER_ADDRESS"
    else
        echo -e "  ${YELLOW}⚠ USDR_ADDRESS or RELAYER_ADDRESS not set${NC}"
        ((WARNINGS++))
    fi
    echo ""

    echo -e "${BLUE}[2/2] Checking USDR Mint Limits${NC}"
    if [ -n "$USDR_ADDRESS" ]; then
        daily_limit=$(cast call "$USDR_ADDRESS" "dailyMintLimit()(uint256)" --rpc-url "$RPC_URL" 2>/dev/null || echo "0")
        single_limit=$(cast call "$USDR_ADDRESS" "singleMintLimit()(uint256)" --rpc-url "$RPC_URL" 2>/dev/null || echo "0")

        if [ "$daily_limit" != "0" ] && [ "$single_limit" != "0" ]; then
            daily_formatted=$(echo "scale=2; $daily_limit / 1000000" | bc)
            single_formatted=$(echo "scale=2; $single_limit / 1000000" | bc)
            echo -e "  ${GREEN}✓ Daily mint limit: $daily_formatted USDR${NC}"
            echo -e "  ${GREEN}✓ Single mint limit: $single_formatted USDR${NC}"
        else
            echo -e "  ${RED}✗ USDR mint limits not configured${NC}"
            echo -e "    ${YELLOW}Fix: cast send $USDR_ADDRESS \"setMintLimits(uint256,uint256)\" 1000000000000 100000000000 --rpc-url \$RPC_URL --private-key \$PRIVATE_KEY${NC}"
            ((ERRORS++))
        fi
    fi
fi

# ==========================================
# SUMMARY
# ==========================================
echo ""
echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}  Verification Summary${NC}"
echo -e "${BLUE}========================================${NC}"
echo ""

if [ $ERRORS -eq 0 ] && [ $WARNINGS -eq 0 ]; then
    echo -e "${GREEN}✓ All checks passed! Deployment is correctly configured.${NC}"
elif [ $ERRORS -eq 0 ]; then
    echo -e "${YELLOW}⚠ $WARNINGS warnings (some checks skipped)${NC}"
    echo -e "${GREEN}✓ No critical errors found.${NC}"
else
    echo -e "${RED}✗ $ERRORS errors found${NC}"
    echo -e "${YELLOW}⚠ $WARNINGS warnings${NC}"
    echo ""
    echo -e "${YELLOW}Please fix the errors above before using the contracts.${NC}"
    exit 1
fi
