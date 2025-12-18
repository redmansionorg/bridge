// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/ArbUsdcVault.sol";
import "../src/RMH.sol";
import "../src/RMHInvestorVesting.sol";
import "../src/RMHTeamVesting.sol";
import "../src/CrowdDeposit.sol";

/**
 * @title DeployArbitrum
 * @notice Deployment script for Arbitrum contracts
 *
 * Deployment order:
 * 1. RMHInvestorVesting (A round)
 * 2. RMHInvestorVesting (B round)
 * 3. RMHTeamVesting
 * 4. RMH (mints to vesting contracts + treasury)
 * 5. ArbUsdcVault
 * 6. CrowdDeposit
 *
 * Usage:
 * forge script script/DeployArbitrum.s.sol:DeployArbitrum \
 *   --rpc-url $ARBITRUM_RPC_URL \
 *   --broadcast \
 *   --verify
 */
contract DeployArbitrum is Script {
    // Arbitrum USDC address
    address constant USDC_ARBITRUM = 0xaf88d065e77c8cC2239327C5EDb3A432268e5831;

    // Deployment parameters (update before mainnet)
    address public admin;
    address public treasury;  // Safe multisig
    address public relayer;

    // Deployed contracts
    RMHInvestorVesting public aRoundVesting;
    RMHInvestorVesting public bRoundVesting;
    RMHTeamVesting public teamVesting;
    RMH public rmh;
    ArbUsdcVault public vault;
    CrowdDeposit public crowdDeposit;

    function setUp() public {
        // Load from environment
        admin = vm.envAddress("ADMIN_ADDRESS");
        treasury = vm.envAddress("TREASURY_ADDRESS");
        relayer = vm.envAddress("RELAYER_ADDRESS");
    }

    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerPrivateKey);

        // 1. Deploy A Round Vesting (placeholder RMH address, will update)
        // We need a temporary approach since RMH needs vesting addresses
        // Solution: Deploy vesting contracts with a placeholder, then deploy RMH

        // First pass: Deploy vestings with deployer as placeholder for RMH
        // We'll use a create2 approach or just accept they need RMH set later

        // Actually, let's deploy in correct order:
        // Vestings need RMH address, but RMH needs vesting addresses
        // Solution: Use deterministic deployment or deploy vestings first with placeholder

        // Simpler approach: Deploy vestings that accept RMH in constructor
        // We need to compute RMH address ahead of time or restructure

        // For now, let's assume we know the RMH address via create2 or we deploy
        // vestings first with a mock, then redeploy with real RMH

        // Practical solution: Vestings take RMH as immutable, so we need to know it first
        // Use vm.computeCreateAddress to predict RMH address

        address deployer = vm.addr(deployerPrivateKey);
        uint256 nonce = vm.getNonce(deployer);

        // Compute future addresses
        // Nonce 0: aRoundVesting
        // Nonce 1: bRoundVesting
        // Nonce 2: teamVesting
        // Nonce 3: RMH
        // Nonce 4: vault
        // Nonce 5: crowdDeposit

        address predictedRmh = vm.computeCreateAddress(deployer, nonce + 3);

        console.log("Predicted RMH address:", predictedRmh);

        // 1. Deploy A Round Vesting
        aRoundVesting = new RMHInvestorVesting(predictedRmh, admin);
        console.log("A Round Vesting deployed:", address(aRoundVesting));

        // 2. Deploy B Round Vesting
        bRoundVesting = new RMHInvestorVesting(predictedRmh, admin);
        console.log("B Round Vesting deployed:", address(bRoundVesting));

        // 3. Deploy Team Vesting
        teamVesting = new RMHTeamVesting(predictedRmh, admin);
        console.log("Team Vesting deployed:", address(teamVesting));

        // 4. Deploy RMH
        rmh = new RMH(
            admin,
            address(aRoundVesting),
            address(bRoundVesting),
            address(teamVesting),
            treasury
        );
        console.log("RMH deployed:", address(rmh));

        // Verify prediction
        require(address(rmh) == predictedRmh, "RMH address mismatch");

        // 5. Deploy Vault
        vault = new ArbUsdcVault(USDC_ARBITRUM, admin);
        console.log("ArbUsdcVault deployed:", address(vault));

        // 6. Deploy CrowdDeposit
        crowdDeposit = new CrowdDeposit(
            USDC_ARBITRUM,
            address(vault),
            treasury,
            admin
        );
        console.log("CrowdDeposit deployed:", address(crowdDeposit));

        vm.stopBroadcast();

        // Log configuration steps needed
        console.log("\n=== Post-deployment configuration needed ===");
        console.log("1. Set relayer on vault:");
        console.log("   vault.addRelayer(", relayer, ")");
        console.log("2. Set vesting allocator:");
        console.log("   aRoundVesting.setAllocator(", address(crowdDeposit), ")");
        console.log("   bRoundVesting.setAllocator(", address(crowdDeposit), ")");
        console.log("3. Set investor vesting on CrowdDeposit:");
        console.log("   crowdDeposit.setInvestorVesting(", address(aRoundVesting), ") // for A round");
        console.log("4. Add team beneficiaries to teamVesting");
        console.log("5. Add whitelist for A round investors");
    }
}

/**
 * @title ConfigureArbitrum
 * @notice Post-deployment configuration script
 */
contract ConfigureArbitrum is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        // Load deployed addresses from environment
        address vaultAddr = vm.envAddress("VAULT_ADDRESS");
        address aRoundVestingAddr = vm.envAddress("A_ROUND_VESTING_ADDRESS");
        address bRoundVestingAddr = vm.envAddress("B_ROUND_VESTING_ADDRESS");
        address crowdDepositAddr = vm.envAddress("CROWD_DEPOSIT_ADDRESS");
        address relayer = vm.envAddress("RELAYER_ADDRESS");

        ArbUsdcVault vault = ArbUsdcVault(vaultAddr);
        RMHInvestorVesting aRoundVesting = RMHInvestorVesting(aRoundVestingAddr);
        RMHInvestorVesting bRoundVesting = RMHInvestorVesting(bRoundVestingAddr);
        CrowdDeposit crowdDeposit = CrowdDeposit(crowdDepositAddr);

        vm.startBroadcast(deployerPrivateKey);

        // 1. Add relayer to vault
        vault.addRelayer(relayer);

        // 2. Set allocators on vesting contracts
        aRoundVesting.setAllocator(crowdDepositAddr);
        bRoundVesting.setAllocator(crowdDepositAddr);

        // 3. Set vesting address on CrowdDeposit (start with A round)
        crowdDeposit.setInvestorVesting(aRoundVestingAddr);

        vm.stopBroadcast();

        console.log("Configuration complete");
    }
}
