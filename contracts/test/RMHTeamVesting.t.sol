// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/RMHTeamVesting.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockRMH is ERC20 {
    constructor() ERC20("RMC Holder", "RMH") {
        _mint(msg.sender, 100_000_000 * 1e18);
    }
}

contract RMHTeamVestingTest is Test {
    RMHTeamVesting public vesting;
    MockRMH public rmh;

    address public admin = address(0x1);
    address public dev1 = address(0x2);
    address public dev2 = address(0x3);
    address public creator1 = address(0x4);
    address public treasury = address(0x5);

    uint256 public constant CLIFF_DURATION = 180 days;
    uint256 public constant VESTING_DURATION = 5 * 365 days;

    function setUp() public {
        rmh = new MockRMH();

        vm.prank(admin);
        vesting = new RMHTeamVesting(address(rmh), admin);

        // Transfer RMH to vesting contract
        rmh.transfer(address(vesting), 30_000_000 * 1e18);
    }

    // ==================== Add Beneficiary Tests ====================

    function test_AddBeneficiary() public {
        uint256 amount = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, amount);

        (uint256 allocation,,,) = vesting.beneficiaries(dev1);
        assertEq(allocation, amount);
        assertEq(vesting.totalAllocated(), amount);
    }

    function test_AddBeneficiaries_Batch() public {
        address[] memory addresses = new address[](3);
        addresses[0] = dev1;
        addresses[1] = dev2;
        addresses[2] = creator1;

        uint256[] memory amounts = new uint256[](3);
        amounts[0] = 1_000_000 * 1e18;
        amounts[1] = 2_000_000 * 1e18;
        amounts[2] = 500_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiaries(addresses, amounts);

        assertEq(vesting.totalAllocated(), 3_500_000 * 1e18);
        assertEq(vesting.beneficiaryCount(), 3);
    }

    function test_AddBeneficiary_OnlyAdmin() public {
        vm.expectRevert();
        vm.prank(dev1);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);
    }

    function test_AddBeneficiary_AlreadyExists() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.expectRevert(RMHTeamVesting.BeneficiaryExists.selector);
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 500_000 * 1e18);
    }

    function test_IncreaseAllocation() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.increaseAllocation(dev1, 500_000 * 1e18);

        (uint256 allocation,,,) = vesting.beneficiaries(dev1);
        assertEq(allocation, 1_500_000 * 1e18);
    }

    // ==================== Cliff Tests ====================

    function test_CliffNotEnded() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.startVesting();

        assertFalse(vesting.cliffEnded());

        // Try to claim before cliff ends
        vm.warp(block.timestamp + CLIFF_DURATION - 1);

        vm.expectRevert(RMHTeamVesting.CliffNotEnded.selector);
        vm.prank(dev1);
        vesting.claim();
    }

    function test_CliffEnded() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + CLIFF_DURATION);

        assertTrue(vesting.cliffEnded());
    }

    function test_TimeUntilCliffEnds() public {
        assertEq(vesting.timeUntilCliffEnds(), CLIFF_DURATION);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + CLIFF_DURATION / 2);
        assertApproxEqRel(vesting.timeUntilCliffEnds(), CLIFF_DURATION / 2, 0.01e18);

        vm.warp(block.timestamp + CLIFF_DURATION);
        assertEq(vesting.timeUntilCliffEnds(), 0);
    }

    // ==================== Vesting Calculation Tests ====================

    function test_VestedAmount_DuringCliff() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // During cliff, nothing vested
        vm.warp(block.timestamp + CLIFF_DURATION - 1);
        assertEq(vesting.vestedAmount(dev1), 0);
    }

    function test_VestedAmount_AfterCliff() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Right after cliff, still 0 (linear starts from 0)
        vm.warp(block.timestamp + CLIFF_DURATION);
        assertEq(vesting.vestedAmount(dev1), 0);

        // Halfway through vesting period (after cliff)
        vm.warp(block.timestamp + VESTING_DURATION / 2);
        uint256 vested = vesting.vestedAmount(dev1);
        assertApproxEqRel(vested, allocation / 2, 0.01e18);
    }

    function test_VestedAmount_FullyVested() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // After cliff + full vesting duration
        vm.warp(block.timestamp + CLIFF_DURATION + VESTING_DURATION + 1);
        assertEq(vesting.vestedAmount(dev1), allocation);
    }

    // ==================== Claim Tests ====================

    function test_Claim_AfterCliff() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Warp to cliff + half vesting
        vm.warp(block.timestamp + CLIFF_DURATION + VESTING_DURATION / 2);

        uint256 claimable = vesting.claimableAmount(dev1);
        assertTrue(claimable > 0);

        vm.prank(dev1);
        vesting.claim();

        assertEq(rmh.balanceOf(dev1), claimable);
    }

    function test_Claim_BeforeVestingStart() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.expectRevert(RMHTeamVesting.VestingNotStarted.selector);
        vm.prank(dev1);
        vesting.claim();
    }

    function test_Claim_FullAmount() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Warp to end
        vm.warp(block.timestamp + CLIFF_DURATION + VESTING_DURATION + 1);

        vm.prank(dev1);
        vesting.claim();

        assertEq(rmh.balanceOf(dev1), allocation);
    }

    // ==================== Revocation Tests ====================

    function test_RevokeAllocation_BeforeCliff() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Revoke during cliff (nothing vested)
        vm.warp(block.timestamp + CLIFF_DURATION / 2);

        vm.prank(admin);
        vesting.revokeAllocation(dev1);

        (,, bool revoked,) = vesting.beneficiaries(dev1);
        assertTrue(revoked);
        assertEq(vesting.totalRevoked(), allocation);
    }

    function test_RevokeAllocation_AfterPartialVesting() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // Revoke after cliff + 50% vesting
        vm.warp(block.timestamp + CLIFF_DURATION + VESTING_DURATION / 2);

        uint256 vestedAtRevoke = vesting.vestedAmount(dev1);

        vm.prank(admin);
        vesting.revokeAllocation(dev1);

        // Unvested amount should be tracked
        uint256 unvested = allocation - vestedAtRevoke;
        assertEq(vesting.totalRevoked(), unvested);

        // Beneficiary can still claim vested amount
        vm.prank(dev1);
        vesting.claim();

        assertApproxEqRel(rmh.balanceOf(dev1), vestedAtRevoke, 0.01e18);
    }

    function test_RevokeAllocation_CannotRevokeAfterRevoked() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.revokeAllocation(dev1);

        vm.expectRevert(RMHTeamVesting.AlreadyRevoked.selector);
        vm.prank(admin);
        vesting.revokeAllocation(dev1);
    }

    function test_IncreaseAllocation_CannotIncreaseRevoked() public {
        vm.prank(admin);
        vesting.addBeneficiary(dev1, 1_000_000 * 1e18);

        vm.prank(admin);
        vesting.revokeAllocation(dev1);

        vm.expectRevert(RMHTeamVesting.AlreadyRevoked.selector);
        vm.prank(admin);
        vesting.increaseAllocation(dev1, 500_000 * 1e18);
    }

    function test_WithdrawRevoked() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.revokeAllocation(dev1);

        uint256 revoked = vesting.totalRevoked();
        assertTrue(revoked > 0);

        vm.prank(admin);
        vesting.withdrawRevoked(treasury);

        assertEq(rmh.balanceOf(treasury), revoked);
        assertEq(vesting.totalRevoked(), 0);
    }

    // ==================== View Function Tests ====================

    function test_VestingInfo() public {
        uint256 allocation = 1_000_000 * 1e18;

        vm.prank(admin);
        vesting.addBeneficiary(dev1, allocation);

        vm.prank(admin);
        vesting.startVesting();

        // During cliff
        vm.warp(block.timestamp + CLIFF_DURATION / 2);

        (
            uint256 total,
            uint256 vested,
            uint256 claimedAmount,
            uint256 claimable,
            uint256 locked,
            bool isRevoked
        ) = vesting.vestingInfo(dev1);

        assertEq(total, allocation);
        assertEq(vested, 0);
        assertEq(claimedAmount, 0);
        assertEq(claimable, 0);
        assertEq(locked, allocation);
        assertFalse(isRevoked);

        // After cliff + half vesting
        vm.warp(block.timestamp + CLIFF_DURATION / 2 + VESTING_DURATION / 2);

        (total, vested, claimedAmount, claimable, locked, isRevoked) = vesting.vestingInfo(dev1);

        assertEq(total, allocation);
        assertApproxEqRel(vested, allocation / 2, 0.01e18);
        assertEq(claimedAmount, 0);
        assertEq(claimable, vested);
        assertApproxEqRel(locked, allocation / 2, 0.01e18);
        assertFalse(isRevoked);
    }

    function test_TimeUntilFullyVested() public {
        uint256 totalTime = CLIFF_DURATION + VESTING_DURATION;

        assertEq(vesting.timeUntilFullyVested(), totalTime);

        vm.prank(admin);
        vesting.startVesting();

        vm.warp(block.timestamp + CLIFF_DURATION);
        assertApproxEqRel(vesting.timeUntilFullyVested(), VESTING_DURATION, 0.01e18);

        vm.warp(block.timestamp + VESTING_DURATION + 1);
        assertEq(vesting.timeUntilFullyVested(), 0);
    }

    // ==================== Multiple Beneficiaries Tests ====================

    function test_MultipleBeneficiaries() public {
        vm.startPrank(admin);
        vesting.addBeneficiary(dev1, 2_000_000 * 1e18);
        vesting.addBeneficiary(dev2, 1_500_000 * 1e18);
        vesting.addBeneficiary(creator1, 500_000 * 1e18);
        vesting.startVesting();
        vm.stopPrank();

        // Warp to full vesting
        vm.warp(block.timestamp + CLIFF_DURATION + VESTING_DURATION + 1);

        vm.prank(dev1);
        vesting.claim();

        vm.prank(dev2);
        vesting.claim();

        vm.prank(creator1);
        vesting.claim();

        assertEq(rmh.balanceOf(dev1), 2_000_000 * 1e18);
        assertEq(rmh.balanceOf(dev2), 1_500_000 * 1e18);
        assertEq(rmh.balanceOf(creator1), 500_000 * 1e18);
    }
}
