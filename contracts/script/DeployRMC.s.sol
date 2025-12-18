// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/USDR.sol";

/**
 * @title DeployRMC
 * @notice Deployment script for RMC chain contracts
 *
 * Usage:
 * forge script script/DeployRMC.s.sol:DeployRMC \
 *   --rpc-url $RMC_RPC_URL \
 *   --broadcast
 */
contract DeployRMC is Script {
    // Deployment parameters
    address public admin;
    address public relayer;

    // Deployed contracts
    USDR public usdr;

    function setUp() public {
        admin = vm.envAddress("ADMIN_ADDRESS");
        relayer = vm.envAddress("RELAYER_ADDRESS");
    }

    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerPrivateKey);

        // Deploy USDR
        usdr = new USDR(admin);
        console.log("USDR deployed:", address(usdr));

        // Add relayer
        usdr.addRelayer(relayer);
        console.log("Relayer added:", relayer);

        vm.stopBroadcast();

        // Log configuration
        console.log("\n=== USDR Configuration ===");
        console.log("Admin:", admin);
        console.log("Relayer:", relayer);
        console.log("Required signatures:", usdr.requiredSignatures());
        console.log("Daily mint limit:", usdr.dailyMintLimit());
        console.log("Single mint limit:", usdr.singleMintLimit());
    }
}

/**
 * @title ConfigureUSDR
 * @notice Configure USDR after deployment
 */
contract ConfigureUSDR is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address usdrAddr = vm.envAddress("USDR_ADDRESS");

        USDR usdr = USDR(usdrAddr);

        vm.startBroadcast(deployerPrivateKey);

        // Set mint limits (example: 10M daily, 1M per transaction)
        usdr.setMintLimits(10_000_000 * 1e6, 1_000_000 * 1e6);
        console.log("Mint limits set");

        // For production multi-sig (example: 2 of 3)
        // usdr.updateRelayerConfig(2, 3);
        // console.log("Multi-sig configured: 2 of 3");

        vm.stopBroadcast();
    }
}

/**
 * @title AddRelayers
 * @notice Add additional relayers for multi-sig
 */
contract AddRelayers is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address usdrAddr = vm.envAddress("USDR_ADDRESS");

        // Additional relayers (load from env or hardcode for script)
        address relayer2 = vm.envAddress("RELAYER_2_ADDRESS");
        address relayer3 = vm.envAddress("RELAYER_3_ADDRESS");

        USDR usdr = USDR(usdrAddr);

        vm.startBroadcast(deployerPrivateKey);

        usdr.addRelayer(relayer2);
        console.log("Relayer 2 added:", relayer2);

        usdr.addRelayer(relayer3);
        console.log("Relayer 3 added:", relayer3);

        // Update to 2-of-3
        usdr.updateRelayerConfig(2, 3);
        console.log("Multi-sig updated to 2 of 3");

        vm.stopBroadcast();
    }
}
