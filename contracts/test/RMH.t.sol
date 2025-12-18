// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/RMH.sol";

contract RMHTest is Test {
    RMH public rmh;

    address public admin = address(0x1);
    address public aRoundVesting = address(0x2);
    address public bRoundVesting = address(0x3);
    address public teamVesting = address(0x4);
    address public treasury = address(0x5);
    address public user1 = address(0x6);
    address public user2 = address(0x7);

    function setUp() public {
        vm.prank(admin);
        rmh = new RMH(admin, aRoundVesting, bRoundVesting, teamVesting, treasury);
    }

    // ==================== Deployment Tests ====================

    function test_Name() public view {
        assertEq(rmh.name(), "RMC Holder");
    }

    function test_Symbol() public view {
        assertEq(rmh.symbol(), "RMH");
    }

    function test_Decimals() public view {
        assertEq(rmh.decimals(), 18);
    }

    function test_TotalSupply() public view {
        assertEq(rmh.totalSupply(), 100_000_000 * 1e18);
    }

    // ==================== Distribution Tests ====================

    function test_ARoundAllocation() public view {
        // 20% = 20M
        assertEq(rmh.balanceOf(aRoundVesting), 20_000_000 * 1e18);
    }

    function test_BRoundAllocation() public view {
        // 20% = 20M
        assertEq(rmh.balanceOf(bRoundVesting), 20_000_000 * 1e18);
    }

    function test_TeamAllocation() public view {
        // 20% developers + 10% creators = 30M
        assertEq(rmh.balanceOf(teamVesting), 30_000_000 * 1e18);
    }

    function test_TreasuryAllocation() public view {
        // 10% community + 10% operations + 10% reserve = 30M
        assertEq(rmh.balanceOf(treasury), 30_000_000 * 1e18);
    }

    function test_AllocationsSumToTotal() public view {
        uint256 total = rmh.balanceOf(aRoundVesting) +
            rmh.balanceOf(bRoundVesting) +
            rmh.balanceOf(teamVesting) +
            rmh.balanceOf(treasury);

        assertEq(total, rmh.TOTAL_SUPPLY());
    }

    function test_GetDistributionAmounts() public view {
        (uint256 aRound, uint256 bRound, uint256 team, uint256 treasuryAmount) = rmh.getDistributionAmounts();

        assertEq(aRound, 20_000_000 * 1e18);
        assertEq(bRound, 20_000_000 * 1e18);
        assertEq(team, 30_000_000 * 1e18);
        assertEq(treasuryAmount, 30_000_000 * 1e18);
    }

    // ==================== Transfer Tests ====================

    function test_Transfer() public {
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.transfer(user1, amount);

        assertEq(rmh.balanceOf(user1), amount);
    }

    function test_TransferFrom() public {
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.approve(user1, amount);

        vm.prank(user1);
        rmh.transferFrom(treasury, user2, amount);

        assertEq(rmh.balanceOf(user2), amount);
    }

    // ==================== Burn Tests ====================

    function test_Burn() public {
        uint256 burnAmount = 1000 * 1e18;
        uint256 balanceBefore = rmh.balanceOf(treasury);
        uint256 supplyBefore = rmh.totalSupply();

        vm.prank(treasury);
        rmh.burn(burnAmount);

        assertEq(rmh.balanceOf(treasury), balanceBefore - burnAmount);
        assertEq(rmh.totalSupply(), supplyBefore - burnAmount);
    }

    // ==================== Voting Tests ====================

    function test_Delegate() public {
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.transfer(user1, amount);

        // Before delegation, no voting power
        assertEq(rmh.getVotes(user1), 0);

        // Self-delegate
        vm.prank(user1);
        rmh.delegate(user1);

        // Now has voting power
        assertEq(rmh.getVotes(user1), amount);
    }

    function test_DelegateToOther() public {
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.transfer(user1, amount);

        // Delegate to user2
        vm.prank(user1);
        rmh.delegate(user2);

        // user1 has no votes, user2 has the votes
        assertEq(rmh.getVotes(user1), 0);
        assertEq(rmh.getVotes(user2), amount);
    }

    function test_VotingPowerAfterTransfer() public {
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.transfer(user1, amount);

        vm.prank(user1);
        rmh.delegate(user1);

        assertEq(rmh.getVotes(user1), amount);

        // Transfer half to user2
        vm.prank(user1);
        rmh.transfer(user2, amount / 2);

        // Voting power updated automatically
        assertEq(rmh.getVotes(user1), amount / 2);
    }

    function test_GetPastVotes() public {
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.transfer(user1, amount);

        vm.prank(user1);
        rmh.delegate(user1);

        uint256 blockNumber = block.number;

        // Move forward
        vm.roll(block.number + 10);

        // Check past votes
        assertEq(rmh.getPastVotes(user1, blockNumber), amount);
    }

    // ==================== Permit Tests ====================

    function test_Permit() public {
        uint256 privateKey = 0xA11CE;
        address owner = vm.addr(privateKey);
        uint256 amount = 1000 * 1e18;

        vm.prank(treasury);
        rmh.transfer(owner, amount);

        uint256 deadline = block.timestamp + 1 hours;
        uint256 nonce = rmh.nonces(owner);

        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                owner,
                user1,
                amount,
                nonce,
                deadline
            )
        );

        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", rmh.DOMAIN_SEPARATOR(), structHash));

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, digest);

        rmh.permit(owner, user1, amount, deadline, v, r, s);

        assertEq(rmh.allowance(owner, user1), amount);
    }

    // ==================== Constructor Validation Tests ====================

    function test_Constructor_ZeroAdmin() public {
        vm.expectRevert(RMH.ZeroAddress.selector);
        new RMH(address(0), aRoundVesting, bRoundVesting, teamVesting, treasury);
    }

    function test_Constructor_ZeroARoundVesting() public {
        vm.expectRevert(RMH.ZeroAddress.selector);
        new RMH(admin, address(0), bRoundVesting, teamVesting, treasury);
    }

    function test_Constructor_ZeroBRoundVesting() public {
        vm.expectRevert(RMH.ZeroAddress.selector);
        new RMH(admin, aRoundVesting, address(0), teamVesting, treasury);
    }

    function test_Constructor_ZeroTeamVesting() public {
        vm.expectRevert(RMH.ZeroAddress.selector);
        new RMH(admin, aRoundVesting, bRoundVesting, address(0), treasury);
    }

    function test_Constructor_ZeroTreasury() public {
        vm.expectRevert(RMH.ZeroAddress.selector);
        new RMH(admin, aRoundVesting, bRoundVesting, teamVesting, address(0));
    }

    // ==================== Immutable Address Tests ====================

    function test_ImmutableAddresses() public view {
        assertEq(rmh.aRoundVesting(), aRoundVesting);
        assertEq(rmh.bRoundVesting(), bRoundVesting);
        assertEq(rmh.teamVesting(), teamVesting);
        assertEq(rmh.treasury(), treasury);
    }
}
