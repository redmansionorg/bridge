// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/CrowdDeposit.sol";
import "../src/RMHInvestorVesting.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract MockRMH is ERC20 {
    constructor() ERC20("RMC Holder", "RMH") {
        _mint(msg.sender, 100_000_000 * 1e18);
    }
}

contract CrowdDepositTest is Test {
    CrowdDeposit public crowdDeposit;
    RMHInvestorVesting public vesting;
    MockUSDC public usdc;
    MockRMH public rmh;

    address public admin = address(0x1);
    address public vault = address(0x2);
    address public treasury = address(0x3);
    address public investor1 = address(0x4);
    address public investor2 = address(0x5);

    function setUp() public {
        usdc = new MockUSDC();
        rmh = new MockRMH();

        vm.startPrank(admin);

        // Deploy vesting first
        vesting = new RMHInvestorVesting(address(rmh), admin);

        // Deploy CrowdDeposit
        crowdDeposit = new CrowdDeposit(address(usdc), vault, treasury, admin);

        // Setup vesting allocator
        vesting.setAllocator(address(crowdDeposit));
        crowdDeposit.setInvestorVesting(address(vesting));

        vm.stopPrank();

        // Transfer RMH to vesting
        rmh.transfer(address(vesting), 40_000_000 * 1e18);

        // Mint USDC to investors
        usdc.mint(investor1, 100_000 * 1e6);
        usdc.mint(investor2, 100_000 * 1e6);

        // Approve
        vm.prank(investor1);
        usdc.approve(address(crowdDeposit), type(uint256).max);
        vm.prank(investor2);
        usdc.approve(address(crowdDeposit), type(uint256).max);
    }

    // ==================== Round Configuration Tests ====================

    function test_DefaultARoundConfig() public view {
        (
            uint256 rate,
            uint256 cap,
            uint256 minDeposit,
            uint256 maxDeposit,
            uint256 raised,
            bool whitelistRequired
        ) = crowdDeposit.roundConfigs(CrowdDeposit.Round.A);

        assertEq(rate, 20 * 1e18);              // 1 USDC = 20 RMH
        assertEq(cap, 1_000_000 * 1e6);         // $1M
        assertEq(minDeposit, 100 * 1e6);        // $100
        assertEq(maxDeposit, 50_000 * 1e6);     // $50K
        assertEq(raised, 0);
        assertTrue(whitelistRequired);
    }

    function test_DefaultBRoundConfig() public view {
        (
            uint256 rate,
            uint256 cap,
            uint256 minDeposit,
            uint256 maxDeposit,
            uint256 raised,
            bool whitelistRequired
        ) = crowdDeposit.roundConfigs(CrowdDeposit.Round.B);

        assertEq(rate, 2 * 1e18);               // 1 USDC = 2 RMH
        assertEq(cap, 10_000_000 * 1e6);        // $10M
        assertEq(minDeposit, 100 * 1e6);        // $100
        assertEq(maxDeposit, 100_000 * 1e6);    // $100K
        assertEq(raised, 0);
        assertFalse(whitelistRequired);
    }

    function test_SetRoundConfig() public {
        vm.prank(admin);
        crowdDeposit.setRoundConfig(
            CrowdDeposit.Round.A,
            25 * 1e18,          // 1 USDC = 25 RMH
            2_000_000 * 1e6,    // $2M cap
            50 * 1e6,           // $50 min
            100_000 * 1e6,      // $100K max
            false               // No whitelist
        );

        (uint256 rate, uint256 cap,,,, bool whitelistRequired) = crowdDeposit.roundConfigs(CrowdDeposit.Round.A);

        assertEq(rate, 25 * 1e18);
        assertEq(cap, 2_000_000 * 1e6);
        assertFalse(whitelistRequired);
    }

    // ==================== Round Management Tests ====================

    function test_StartRound() public {
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        assertEq(uint256(crowdDeposit.currentRound()), uint256(CrowdDeposit.Round.A));
        assertTrue(crowdDeposit.roundActive());
    }

    function test_StartRound_OnlyAdmin() public {
        vm.expectRevert();
        vm.prank(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
    }

    function test_StartRound_AlreadyActive() public {
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        vm.expectRevert(CrowdDeposit.RoundAlreadyActive.selector);
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.B);
    }

    function test_EndRound() public {
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        vm.prank(admin);
        crowdDeposit.endRound();

        assertFalse(crowdDeposit.roundActive());
    }

    function test_EndRound_NotActive() public {
        vm.expectRevert(CrowdDeposit.RoundNotActive.selector);
        vm.prank(admin);
        crowdDeposit.endRound();
    }

    // ==================== Whitelist Tests ====================

    function test_AddToWhitelist() public {
        vm.prank(admin);
        crowdDeposit.addToWhitelist(investor1);

        assertTrue(crowdDeposit.whitelisted(investor1));
    }

    function test_AddToWhitelistBatch() public {
        address[] memory users = new address[](2);
        users[0] = investor1;
        users[1] = investor2;

        vm.prank(admin);
        crowdDeposit.addToWhitelistBatch(users);

        assertTrue(crowdDeposit.whitelisted(investor1));
        assertTrue(crowdDeposit.whitelisted(investor2));
    }

    function test_RemoveFromWhitelist() public {
        vm.prank(admin);
        crowdDeposit.addToWhitelist(investor1);

        vm.prank(admin);
        crowdDeposit.removeFromWhitelist(investor1);

        assertFalse(crowdDeposit.whitelisted(investor1));
    }

    // ==================== Deposit Tests ====================

    function test_Deposit_ARound() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        uint256 depositAmount = 1000 * 1e6; // $1000
        uint256 expectedRmh = (depositAmount * 20 * 1e18) / 1e6; // 20,000 RMH

        uint256 vaultBefore = usdc.balanceOf(vault);
        uint256 treasuryBefore = usdc.balanceOf(treasury);

        vm.prank(investor1);
        crowdDeposit.deposit(depositAmount);

        // Check fund split (40% vault, 60% treasury)
        assertEq(usdc.balanceOf(vault), vaultBefore + (depositAmount * 40) / 100);
        assertEq(usdc.balanceOf(treasury), treasuryBefore + (depositAmount * 60) / 100);

        // Check user tracking
        (uint256 deposited, uint256 rmhAllocated) = crowdDeposit.getUserInfoForRound(investor1, CrowdDeposit.Round.A);
        assertEq(deposited, depositAmount);
        assertEq(rmhAllocated, expectedRmh);

        // Check vesting allocation
        assertEq(vesting.allocations(investor1), expectedRmh);
    }

    function test_Deposit_BRound_NoWhitelist() public {
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.B);

        uint256 depositAmount = 1000 * 1e6;
        uint256 expectedRmh = (depositAmount * 2 * 1e18) / 1e6; // 2,000 RMH

        vm.prank(investor1);
        crowdDeposit.deposit(depositAmount);

        (uint256 deposited, uint256 rmhAllocated) = crowdDeposit.getUserInfoForRound(investor1, CrowdDeposit.Round.B);
        assertEq(deposited, depositAmount);
        assertEq(rmhAllocated, expectedRmh);
    }

    function test_Deposit_RoundNotActive() public {
        vm.expectRevert(CrowdDeposit.RoundNotActive.selector);
        vm.prank(investor1);
        crowdDeposit.deposit(1000 * 1e6);
    }

    function test_Deposit_NotWhitelisted() public {
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        vm.expectRevert(CrowdDeposit.NotWhitelisted.selector);
        vm.prank(investor1);
        crowdDeposit.deposit(1000 * 1e6);
    }

    function test_Deposit_BelowMinimum() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        vm.expectRevert(abi.encodeWithSelector(CrowdDeposit.BelowMinDeposit.selector, 50 * 1e6, 100 * 1e6));
        vm.prank(investor1);
        crowdDeposit.deposit(50 * 1e6); // $50 < $100 minimum
    }

    function test_Deposit_ExceedsMax() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        // First deposit at max
        usdc.mint(investor1, 50_000 * 1e6);
        vm.prank(investor1);
        crowdDeposit.deposit(50_000 * 1e6);

        // Second deposit should fail
        vm.expectRevert();
        vm.prank(investor1);
        crowdDeposit.deposit(1000 * 1e6);
    }

    function test_Deposit_ExceedsCap() public {
        // Set small cap for testing
        vm.prank(admin);
        crowdDeposit.setRoundConfig(
            CrowdDeposit.Round.A,
            20 * 1e18,
            5000 * 1e6,     // $5000 cap
            100 * 1e6,
            50_000 * 1e6,
            false
        );

        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        // First deposit
        vm.prank(investor1);
        crowdDeposit.deposit(4000 * 1e6);

        // Second deposit exceeds remaining cap
        vm.expectRevert(abi.encodeWithSelector(CrowdDeposit.RoundCapReached.selector, 1000 * 1e6));
        vm.prank(investor2);
        crowdDeposit.deposit(2000 * 1e6);
    }

    function test_Deposit_MultipleDeposits() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        vm.prank(investor1);
        crowdDeposit.deposit(1000 * 1e6);

        vm.prank(investor1);
        crowdDeposit.deposit(2000 * 1e6);

        (uint256 deposited, uint256 rmhAllocated) = crowdDeposit.getUserInfoForRound(investor1, CrowdDeposit.Round.A);
        assertEq(deposited, 3000 * 1e6);
        assertEq(rmhAllocated, 60_000 * 1e18); // 3000 * 20

        // Check vesting has accumulated allocation
        assertEq(vesting.allocations(investor1), 60_000 * 1e18);
    }

    // ==================== View Function Tests ====================

    function test_GetUserInfo() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        vm.prank(investor1);
        crowdDeposit.deposit(10_000 * 1e6);

        (uint256 deposited, uint256 rmhAllocated, uint256 remaining) = crowdDeposit.getUserInfo(investor1);

        assertEq(deposited, 10_000 * 1e6);
        assertEq(rmhAllocated, 200_000 * 1e18);
        assertEq(remaining, 40_000 * 1e6); // 50K max - 10K deposited
    }

    function test_GetRoundProgress() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        vm.prank(investor1);
        crowdDeposit.deposit(10_000 * 1e6);

        (
            CrowdDeposit.Round round,
            uint256 raised,
            uint256 cap,
            uint256 remaining,
            bool active
        ) = crowdDeposit.getRoundProgress();

        assertEq(uint256(round), uint256(CrowdDeposit.Round.A));
        assertEq(raised, 10_000 * 1e6);
        assertEq(cap, 1_000_000 * 1e6);
        assertEq(remaining, 990_000 * 1e6);
        assertTrue(active);
    }

    function test_CalculateRmhAmount() public {
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.A);

        uint256 rmhAmount = crowdDeposit.calculateRmhAmount(1000 * 1e6);
        assertEq(rmhAmount, 20_000 * 1e18);
    }

    function test_IsEligible() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        assertTrue(crowdDeposit.isEligible(investor1));
        assertFalse(crowdDeposit.isEligible(investor2)); // Not whitelisted
    }

    // ==================== Pause Tests ====================

    function test_Pause() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        crowdDeposit.pause();
        vm.stopPrank();

        vm.expectRevert();
        vm.prank(investor1);
        crowdDeposit.deposit(1000 * 1e6);
    }

    function test_Unpause() public {
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        crowdDeposit.pause();
        crowdDeposit.unpause();
        vm.stopPrank();

        vm.prank(investor1);
        crowdDeposit.deposit(1000 * 1e6);

        (uint256 deposited,,) = crowdDeposit.getUserInfo(investor1);
        assertEq(deposited, 1000 * 1e6);
    }

    // ==================== Address Update Tests ====================

    function test_SetLiquidity() public {
        address newLiquidity = address(0x999);

        vm.prank(admin);
        crowdDeposit.setLiquidity(newLiquidity);

        assertEq(crowdDeposit.liquidity(), newLiquidity);
    }

    function test_SetTreasury() public {
        address newTreasury = address(0x888);

        vm.prank(admin);
        crowdDeposit.setTreasury(newTreasury);

        assertEq(crowdDeposit.treasury(), newTreasury);
    }

    // ==================== Integration Test ====================

    function test_FullFlow_ARoundToBRound() public {
        // Setup A round
        vm.startPrank(admin);
        crowdDeposit.addToWhitelist(investor1);
        crowdDeposit.startRound(CrowdDeposit.Round.A);
        vm.stopPrank();

        // Investor1 participates in A round
        vm.prank(investor1);
        crowdDeposit.deposit(5000 * 1e6);

        // End A round
        vm.prank(admin);
        crowdDeposit.endRound();

        // Start B round
        vm.prank(admin);
        crowdDeposit.startRound(CrowdDeposit.Round.B);

        // Both investors participate in B round (no whitelist needed)
        vm.prank(investor1);
        crowdDeposit.deposit(5000 * 1e6);

        vm.prank(investor2);
        crowdDeposit.deposit(10_000 * 1e6);

        // Check totals
        // Investor1: A round (5000 * 20 = 100K RMH) + B round (5000 * 2 = 10K RMH) = 110K RMH
        assertEq(vesting.allocations(investor1), 110_000 * 1e18);

        // Investor2: B round only (10000 * 2 = 20K RMH)
        assertEq(vesting.allocations(investor2), 20_000 * 1e18);

        // Check fund distribution
        // Total: 5000 + 5000 + 10000 = 20000 USDC
        // Vault: 40% = 8000 USDC
        // Treasury: 60% = 12000 USDC
        assertEq(usdc.balanceOf(vault), 8000 * 1e6);
        assertEq(usdc.balanceOf(treasury), 12_000 * 1e6);
    }
}
