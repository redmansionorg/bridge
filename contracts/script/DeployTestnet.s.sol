// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/USDR.sol";
import "../src/ArbUsdcVault.sol";
import "../src/RMH.sol";
import "../src/RMHInvestorVesting.sol";
import "../src/RMHTeamVesting.sol";
import "../src/CrowdDeposit.sol";

/**
 * @title MockUSDC
 * @notice Mock USDC for testnet
 */
contract MockUSDC {
    string public name = "USD Coin";
    string public symbol = "USDC";
    uint8 public decimals = 6;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
        totalSupply += amount;
        emit Transfer(address(0), to, amount);
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        emit Transfer(msg.sender, to, amount);
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount;
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
        return true;
    }
}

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
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);

        // Use deployer as admin, treasury, relayer for testnet
        address admin = deployer;
        address treasury = deployer;
        address relayer = deployer;

        vm.startBroadcast(deployerPrivateKey);

        // 1. Deploy Mock USDC
        MockUSDC usdc = new MockUSDC();
        console.log("Mock USDC deployed:", address(usdc));

        // Mint some USDC for testing
        usdc.mint(deployer, 1_000_000 * 1e6);
        console.log("Minted 1M USDC to deployer");

        // 2. Compute RMH address
        uint256 nonce = vm.getNonce(deployer);
        address predictedRmh = vm.computeCreateAddress(deployer, nonce + 3);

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
            treasury
        );
        console.log("RMH deployed:", address(rmh));
        require(address(rmh) == predictedRmh, "RMH address mismatch");

        // 5. Deploy Vault
        ArbUsdcVault vault = new ArbUsdcVault(address(usdc), admin);
        console.log("Vault deployed:", address(vault));

        // 6. Deploy CrowdDeposit
        CrowdDeposit crowdDeposit = new CrowdDeposit(
            address(usdc),
            address(vault),
            treasury,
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

        // Deploy USDR
        USDR usdr = new USDR(admin);
        console.log("USDR deployed:", address(usdr));

        // Configure
        usdr.addRelayer(relayer);

        // Set reasonable limits for testnet
        usdr.setMintLimits(1_000_000 * 1e6, 100_000 * 1e6);

        vm.stopBroadcast();

        console.log("\n=== Add to .env ===");
        console.log("USDR_ADDRESS=", address(usdr));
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
