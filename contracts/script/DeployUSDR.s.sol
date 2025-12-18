// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src-rmc/USDR.sol";

/**
 * @title DeployUSDR
 * @notice Simple USDR deployment script for RMC chain
 */
contract DeployUSDR is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);

        console.log("Deployer:", deployer);

        vm.startBroadcast(deployerPrivateKey);

        // Deploy USDR
        USDR usdr = new USDR(deployer);
        console.log("USDR deployed:", address(usdr));

        // Add deployer as relayer
        usdr.addRelayer(deployer);
        console.log("Relayer added:", deployer);

        // Set mint limits (1M daily, 100K per tx)
        usdr.setMintLimits(1_000_000 * 1e6, 100_000 * 1e6);
        console.log("Mint limits set");

        vm.stopBroadcast();

        console.log("");
        console.log("=== Add to .env ===");
        console.log("USDR_ADDRESS=", address(usdr));
    }
}
