// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/ArbUsdcVault.sol";
import "../src/RMH.sol";
import "../src/RMHInvestorVesting.sol";
import "../src/RMHTeamVesting.sol";
import "../src/CrowdDeposit.sol";
import "../src/MockUSDC.sol";

/**
 * @title DeployTestnet
 * @notice Deploy all contracts to testnet (Arbitrum Sepolia + RMC Testnet)
 *
 * This script deploys:
 * 1. Mock USDC (for testing)
 * 2. All Arbitrum contracts
 *
 * Usage:
 * # Deploy to Arbitrum Sepolia
 * forge script script/DeployTestnet.s.sol:DeployArbitrumTestnet \
 *   --rpc-url $ARBITRUM_SEPOLIA_RPC_URL \
 *   --broadcast
 *
 * # Deploy to RMC Testnet
 * forge script script/DeployTestnet.s.sol:DeployRMCTestnet \
 *   --rpc-url $RMC_TESTNET_RPC_URL \
 *   --broadcast
 */
contract DeployArbitrumTestnet is Script {
    // Fixed addresses for fund distribution
    address constant TREASURY_WALLET = 0xe9c0d932921E479e695E8B6FD93cb4D2872F2261;  // 60% of ICO
    address constant LIQUIDITY_WALLET = 0x8A68A3502a71333949F8c681A7208d20DE6725Db; // 40% of ICO

    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);

        // Admin and relayer use deployer for testnet
        address admin = deployer;
        address relayer = deployer;

        vm.startBroadcast(deployerPrivateKey);

        // 1. Deploy Mock USDC
        MockUSDC usdc = new MockUSDC();
        console.log("Mock USDC deployed:", address(usdc));

        // Mint some USDC for testing
        usdc.mint(deployer, 10_000_000 * 1e6);
        console.log("Minted 10M USDC to deployer");

        // 2. Compute RMH address using CREATE formula
        uint256 nonce = vm.getNonce(deployer);
        // RMH will be deployed after 3 vesting contracts (nonce + 3)
        address predictedRmh = computeCreateAddress(deployer, nonce + 3);

        // 3. Deploy Vesting contracts
        RMHInvestorVesting aRoundVesting = new RMHInvestorVesting(predictedRmh, admin);
        console.log("A Round Vesting:", address(aRoundVesting));

        RMHInvestorVesting bRoundVesting = new RMHInvestorVesting(predictedRmh, admin);
        console.log("B Round Vesting:", address(bRoundVesting));

        RMHTeamVesting teamVesting = new RMHTeamVesting(predictedRmh, admin);
        console.log("Team Vesting:", address(teamVesting));

        // 4. Deploy RMH
        RMH rmh = new RMH(
            admin,
            address(aRoundVesting),
            address(bRoundVesting),
            address(teamVesting),
            TREASURY_WALLET  // RMH treasury goes to Treasury wallet
        );
        console.log("RMH deployed:", address(rmh));
        require(address(rmh) == predictedRmh, "RMH address mismatch");

        // 5. Deploy Vault
        ArbUsdcVault vault = new ArbUsdcVault(address(usdc), admin);
        console.log("Vault deployed:", address(vault));

        // 6. Deploy CrowdDeposit
        // Note: CrowdDeposit uses "vault" for 40% and "treasury" for 60%
        // We set vault=LIQUIDITY_WALLET (40%) and treasury=TREASURY_WALLET (60%)
        CrowdDeposit crowdDeposit = new CrowdDeposit(
            address(usdc),
            LIQUIDITY_WALLET,   // 40% goes to Liquidity wallet (called "vault" in contract)
            TREASURY_WALLET,    // 60% goes to Treasury wallet
            admin
        );
        console.log("CrowdDeposit deployed:", address(crowdDeposit));

        // 7. Configure
        vault.addRelayer(relayer);
        aRoundVesting.setAllocator(address(crowdDeposit));
        bRoundVesting.setAllocator(address(crowdDeposit));
        crowdDeposit.setInvestorVesting(address(aRoundVesting));

        // 8. Whitelist deployer and start A round for testing
        crowdDeposit.addToWhitelist(deployer);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        vm.stopBroadcast();

        // Output addresses for .env
        console.log("\n=== Add to .env ===");
        console.log("USDC_ADDRESS=", address(usdc));
        console.log("RMH_ADDRESS=", address(rmh));
        console.log("A_ROUND_VESTING_ADDRESS=", address(aRoundVesting));
        console.log("B_ROUND_VESTING_ADDRESS=", address(bRoundVesting));
        console.log("TEAM_VESTING_ADDRESS=", address(teamVesting));
        console.log("VAULT_ADDRESS=", address(vault));
        console.log("CROWD_DEPOSIT_ADDRESS=", address(crowdDeposit));
    }
}

/**
 * @title DeployRMCTestnet
 * @notice Deploy USDR to RMC testnet
 */
contract DeployRMCTestnet is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);

        address admin = deployer;
        address relayer = deployer;

        vm.startBroadcast(deployerPrivateKey);

        // Deploy USDR - need to import from src-rmc
        // USDR usdr = new USDR(admin);
        // console.log("USDR deployed:", address(usdr));

        // Configure
        // usdr.addRelayer(relayer);

        // Set reasonable limits for testnet
        // usdr.setMintLimits(1_000_000 * 1e6, 100_000 * 1e6);

        vm.stopBroadcast();

        // console.log("\n=== Add to .env ===");
        // console.log("USDR_ADDRESS=", address(usdr));
    }
}

/**
 * @title TestDeposit
 * @notice Test deposit flow on testnet
 */
contract TestDeposit is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        address usdcAddr = vm.envAddress("USDC_ADDRESS");
        address crowdDepositAddr = vm.envAddress("CROWD_DEPOSIT_ADDRESS");

        MockUSDC usdc = MockUSDC(usdcAddr);
        CrowdDeposit crowdDeposit = CrowdDeposit(crowdDepositAddr);

        vm.startBroadcast(deployerPrivateKey);

        // Approve
        usdc.approve(crowdDepositAddr, type(uint256).max);

        // Deposit $1000
        crowdDeposit.deposit(1000 * 1e6);

        vm.stopBroadcast();

        console.log("Deposit successful");
    }
}
