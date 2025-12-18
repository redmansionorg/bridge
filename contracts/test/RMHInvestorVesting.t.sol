// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/RMHInvestorVesting.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockRMH is ERC20 {
    constructor() ERC20("RMC Holder", "RMH") {
        _mint(msg.sender, 100_000_000 * 1e18);
    }
}

contract RMHInvestorVestingTest is Test {
    RMHInvestorVesting public vesting;
    MockRMH public rmh;

    address public admin = address(0x1);
    address public allocator = address(0x2); // CrowdDeposit contract
    address public investor1 = address(0x3);
    address public investor2 = address(0x4);

    uint256 public constant VESTING_DURATION = 365 days;

    function setUp() public {
        rmh = new MockRMH();

        vm.startPrank(admin);
        vesting = new RMHInvestorVesting(address(rmh), admin);
        vesting.setAllocator(allocator);
        vm.stopPrank();

        // Transfer RMH to vesting contract
        rmh.transfer(address(vesting), 40_000_000 * 1e18);
    }

    // ==================== Allocation Tests ====================

    function test_SetAllocation() public {
        uint256 amount = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, amount);

        assertEq(vesting.allocations(investor1), amount);
        assertEq(vesting.totalAllocated(), amount);
    }

    function test_AddAllocation() public {
        vm.prank(allocator);
        vesting.setAllocation(investor1, 500_000 * 1e18);

        vm.prank(allocator);
        vesting.addAllocation(investor1, 500_000 * 1e18);

        assertEq(vesting.allocations(investor1), 1_000_000 * 1e18);
    }

    function test_SetAllocation_OnlyAllocator() public {
        vm.expectRevert();
        vm.prank(investor1);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);
    }

    function test_SetAllocation_ZeroAddress() public {
        vm.expectRevert(RMHInvestorVesting.ZeroAddress.selector);
        vm.prank(allocator);
        vesting.setAllocation(address(0), 1_000_000 * 1e18);
    }

    function test_SetAllocation_ZeroAmount() public {
        vm.expectRevert(RMHInvestorVesting.ZeroAmount.selector);
        vm.prank(allocator);
        vesting.setAllocation(investor1, 0);
    }

    function test_SetAllocation_AfterVestingStarted() public {
        vm.prank(admin);
        vesting.startVesting();

        vm.expectRevert(RMHInvestorVesting.VestingAlreadyStarted.selector);
        vm.prank(allocator);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);
    }

    // ==================== Vesting Start Tests ====================

    function test_StartVesting() public {
        vm.prank(admin);
        vesting.startVesting();

        assertTrue(vesting.vestingStarted());
        assertEq(vesting.vestingStartTime(), block.timestamp);
    }

    function test_StartVestingAt() public {
        uint256 futureTime = block.timestamp + 30 days;

        vm.prank(admin);
        vesting.startVestingAt(futureTime);

        assertTrue(vesting.vestingStarted());
        assertEq(vesting.vestingStartTime(), futureTime);
    }

    function test_StartVesting_OnlyAdmin() public {
        vm.expectRevert();
        vm.prank(investor1);
        vesting.startVesting();
    }

    function test_StartVesting_AlreadyStarted() public {
        vm.prank(admin);
        vesting.startVesting();

        vm.expectRevert(RMHInvestorVesting.VestingAlreadyStarted.selector);
        vm.prank(admin);
        vesting.startVesting();
    }

    // ==================== Vesting Calculation Tests ====================

    function test_VestedAmount_BeforeStart() public {
        vm.prank(allocator);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);

        assertEq(vesting.vestedAmount(investor1), 0);
    }

    function test_VestedAmount_AtStart() public {
        vm.prank(allocator);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.startVesting();

        // At start, nothing vested yet
        assertEq(vesting.vestedAmount(investor1), 0);
    }

    function test_VestedAmount_Halfway() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Warp to halfway
        vm.warp(block.timestamp + VESTING_DURATION / 2);

        // Should be ~50% vested
        uint256 vested = vesting.vestedAmount(investor1);
        assertApproxEqRel(vested, allocation / 2, 0.01e18); // 1% tolerance
    }

    function test_VestedAmount_FullyVested() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Warp past vesting duration
        vm.warp(block.timestamp + VESTING_DURATION + 1);

        assertEq(vesting.vestedAmount(investor1), allocation);
    }

    // ==================== Claim Tests ====================

    function test_Claim() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Warp to halfway
        vm.warp(block.timestamp + VESTING_DURATION / 2);

        uint256 claimable = vesting.claimableAmount(investor1);
        assertTrue(claimable > 0);

        vm.prank(investor1);
        vesting.claim();

        assertEq(rmh.balanceOf(investor1), claimable);
        assertEq(vesting.claimed(investor1), claimable);
    }

    function test_Claim_BeforeVestingStart() public {
        vm.prank(allocator);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);

        vm.expectRevert(RMHInvestorVesting.VestingNotStarted.selector);
        vm.prank(investor1);
        vesting.claim();
    }

    function test_Claim_NoAllocation() public {
        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + VESTING_DURATION / 2);

        vm.expectRevert(RMHInvestorVesting.NoAllocation.selector);
        vm.prank(investor1);
        vesting.claim();
    }

    function test_Claim_NothingToClaim() public {
        vm.prank(allocator);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.startVesting();

        // Try to claim at start (nothing vested)
        vm.expectRevert(RMHInvestorVesting.NothingToClaim.selector);
        vm.prank(investor1);
        vesting.claim();
    }

    function test_Claim_MultipleTimes() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // First claim at 25%
        vm.warp(block.timestamp + VESTING_DURATION / 4);
        vm.prank(investor1);
        vesting.claim();

        uint256 firstClaim = rmh.balanceOf(investor1);

        // Second claim at 75%
        vm.warp(block.timestamp + VESTING_DURATION / 2);
        vm.prank(investor1);
        vesting.claim();

        uint256 totalClaimed = rmh.balanceOf(investor1);
        assertTrue(totalClaimed > firstClaim);
    }

    function test_Claim_FullAmount() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Warp to end
        vm.warp(block.timestamp + VESTING_DURATION + 1);

        vm.prank(investor1);
        vesting.claim();

        assertEq(rmh.balanceOf(investor1), allocation);
    }

    // ==================== View Function Tests ====================

    function test_ClaimableAmount() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        // Before vesting
        assertEq(vesting.claimableAmount(investor1), 0);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + VESTING_DURATION / 2);

        uint256 claimable = vesting.claimableAmount(investor1);
        assertApproxEqRel(claimable, allocation / 2, 0.01e18);
    }

    function test_LockedAmount() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        // Before vesting, all locked
        assertEq(vesting.lockedAmount(investor1), allocation);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + VESTING_DURATION / 2);

        uint256 locked = vesting.lockedAmount(investor1);
        assertApproxEqRel(locked, allocation / 2, 0.01e18);
    }

    function test_VestingInfo() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(allocator);
        vesting.setAllocation(investor1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + VESTING_DURATION / 2);

        (
            uint256 total,
            uint256 vested,
            uint256 claimedAmount,
            uint256 claimable,
            uint256 locked
        ) = vesting.vestingInfo(investor1);

        assertEq(total, allocation);
        assertApproxEqRel(vested, allocation / 2, 0.01e18);
        assertEq(claimedAmount, 0);
        assertEq(claimable, vested);
        assertApproxEqRel(locked, allocation / 2, 0.01e18);
    }

    function test_TimeUntilFullyVested() public {
        assertEq(vesting.timeUntilFullyVested(), VESTING_DURATION);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + VESTING_DURATION / 2);

        assertApproxEqRel(vesting.timeUntilFullyVested(), VESTING_DURATION / 2, 0.01e18);

        vm.warp(block.timestamp + VESTING_DURATION);

        assertEq(vesting.timeUntilFullyVested(), 0);
    }

    // ==================== Multiple Investors Tests ====================

    function test_MultipleInvestors() public {
        vm.startPrank(allocator);
        vesting.setAllocation(investor1, 1_000_000 * 1e18);
        vesting.setAllocation(investor2, 2_000_000 * 1e18);
        vm.stopPrank();

        assertEq(vesting.totalAllocated(), 3_000_000 * 1e18);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + VESTING_DURATION);

        vm.prank(investor1);
        vesting.claim();

        vm.prank(investor2);
        vesting.claim();

        assertEq(rmh.balanceOf(investor1), 1_000_000 * 1e18);
        assertEq(rmh.balanceOf(investor2), 2_000_000 * 1e18);
    }
}
