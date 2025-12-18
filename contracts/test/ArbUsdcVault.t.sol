// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/ArbUsdcVault.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

// Mock USDC for testing
contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract ArbUsdcVaultTest is Test {
    ArbUsdcVault public vault;
    MockUSDC public usdc;

    address public admin = address(0x1);
    address public relayer = address(0x2);
    address public user1 = address(0x3);
    address public user2 = address(0x4);
    address public treasury = address(0x5);

    uint256 public relayerPrivateKey = 0xA11CE;
    address public relayerSigner;

    function setUp() public {
        relayerSigner = vm.addr(relayerPrivateKey);

        usdc = new MockUSDC();

        vm.startPrank(admin);
        vault = new ArbUsdcVault(address(usdc), admin);
        vault.addRelayer(relayer);
        vault.addRelayer(relayerSigner);
        vm.stopPrank();

        // Mint USDC to users
        usdc.mint(user1, 1_000_000 * 1e6);
        usdc.mint(user2, 1_000_000 * 1e6);

        // Approve vault
        vm.prank(user1);
        usdc.approve(address(vault), type(uint256).max);
        vm.prank(user2);
        usdc.approve(address(vault), type(uint256).max);
    }

    // ==================== Deposit Tests ====================

    function test_Deposit() public {
        uint256 amount = 10_000 * 1e6;

        vm.prank(user1);
        uint256 nonce = vault.deposit(amount);

        assertEq(nonce, 0);

        // Check fee calculation (0.1% = 10 bps, min 1 USDC)
        uint256 expectedFee = 10 * 1e6; // 0.1% of 10,000 = 10
        uint256 expectedNet = amount - expectedFee;

        (address depositor, uint256 netAmount, uint256 fee,,, ) = vault.getDeposit(0);
        assertEq(depositor, user1);
        assertEq(netAmount, expectedNet);
        assertEq(fee, expectedFee);
    }

    function test_Deposit_MinFee() public {
        uint256 amount = 500 * 1e6; // $500

        vm.prank(user1);
        vault.deposit(amount);

        // Fee should be min fee (1 USDC) since 0.1% of 500 = 0.5 < 1
        (, uint256 netAmount, uint256 fee,,, ) = vault.getDeposit(0);
        assertEq(fee, 1 * 1e6);
        assertEq(netAmount, amount - 1 * 1e6);
    }

    function test_Deposit_IncreasesNonce() public {
        vm.prank(user1);
        uint256 nonce1 = vault.deposit(1000 * 1e6);

        vm.prank(user1);
        uint256 nonce2 = vault.deposit(1000 * 1e6);

        assertEq(nonce1, 0);
        assertEq(nonce2, 1);
    }

    function test_Deposit_ZeroAmount() public {
        vm.expectRevert();
        vm.prank(user1);
        vault.deposit(0);
    }

    function test_Deposit_AmountTooLow() public {
        // Amount less than or equal to fee
        vm.expectRevert();
        vm.prank(user1);
        vault.deposit(1 * 1e6); // Only 1 USDC, fee is 1 USDC
    }

    // ==================== Fee Configuration Tests ====================

    function test_SetFeeConfig() public {
        vm.prank(admin);
        vault.setFeeConfig(50, 5 * 1e6); // 0.5%, min $5

        assertEq(vault.bridgeFeeRate(), 50);
        assertEq(vault.minBridgeFee(), 5 * 1e6);
    }

    function test_SetFeeConfig_MaxRate() public {
        vm.expectRevert();
        vm.prank(admin);
        vault.setFeeConfig(1001, 0); // > 10%
    }

    function test_WithdrawFees() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        uint256 fees = vault.collectedFees();
        assertTrue(fees > 0);

        vm.prank(admin);
        vault.withdrawFees(treasury, fees);

        assertEq(vault.collectedFees(), 0);
        assertEq(usdc.balanceOf(treasury), fees);
    }

    // ==================== Withdrawal Tests ====================

    function test_SimpleWithdraw() public {
        // First deposit some USDC
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        bytes32 rmcTxHash = keccak256("rmcTx123");
        uint256 rmcNonce = 1;
        uint256 amount = 5_000 * 1e6;

        uint256 user2BalanceBefore = usdc.balanceOf(user2);

        vm.prank(relayer);
        vault.withdraw(user2, amount, rmcTxHash, rmcNonce);

        assertEq(usdc.balanceOf(user2), user2BalanceBefore + amount);
    }

    function test_WithdrawWithSignatures() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        bytes32 rmcTxHash = keccak256("rmcTx123");
        uint256 rmcNonce = 1;
        uint256 amount = 5_000 * 1e6;

        // Build message hash
        bytes32 messageHash = keccak256(
            abi.encodePacked(block.chainid, address(vault), user2, amount, rmcTxHash, rmcNonce)
        );
        bytes32 ethSignedHash = MessageHashUtils.toEthSignedMessageHash(messageHash);

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(relayerPrivateKey, ethSignedHash);
        bytes memory signature = abi.encodePacked(r, s, v);

        bytes[] memory signatures = new bytes[](1);
        signatures[0] = signature;

        uint256 user2BalanceBefore = usdc.balanceOf(user2);

        vault.withdrawWithSignatures(user2, amount, rmcTxHash, rmcNonce, signatures);

        assertEq(usdc.balanceOf(user2), user2BalanceBefore + amount);
    }

    function test_Withdraw_ReplayProtection() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        bytes32 rmcTxHash = keccak256("rmcTx123");
        uint256 rmcNonce = 1;

        vm.prank(relayer);
        vault.withdraw(user2, 1000 * 1e6, rmcTxHash, rmcNonce);

        // Same withdrawal should fail
        vm.expectRevert();
        vm.prank(relayer);
        vault.withdraw(user2, 1000 * 1e6, rmcTxHash, rmcNonce);
    }

    // ==================== Refund Tests ====================

    function test_Refund_OnlyWhenPaused() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        vm.expectRevert();
        vm.prank(relayer);
        vault.refund(0);
    }

    function test_Refund() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        uint256 user1BalanceBefore = usdc.balanceOf(user1);
        (,uint256 netAmount, uint256 fee,,,) = vault.getDeposit(0);

        // Pause vault
        vm.prank(admin);
        vault.pause();

        // Execute refund
        vm.prank(relayer);
        vault.refund(0);

        // User should receive full amount back (net + fee)
        assertEq(usdc.balanceOf(user1), user1BalanceBefore + netAmount + fee);
    }

    function test_Refund_CannotRefundProcessed() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        // Mark as processed
        vm.prank(relayer);
        vault.markDepositProcessed(0);

        // Pause
        vm.prank(admin);
        vault.pause();

        // Refund should fail
        vm.expectRevert();
        vm.prank(relayer);
        vault.refund(0);
    }

    function test_Refund_CannotRefundTwice() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        vm.prank(admin);
        vault.pause();

        vm.prank(relayer);
        vault.refund(0);

        // Second refund should fail
        vm.expectRevert();
        vm.prank(relayer);
        vault.refund(0);
    }

    // ==================== Pause Tests ====================

    function test_Pause_BlocksDeposit() public {
        vm.prank(admin);
        vault.pause();

        vm.expectRevert();
        vm.prank(user1);
        vault.deposit(1000 * 1e6);
    }

    function test_Pause_BlocksWithdraw() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        vm.prank(admin);
        vault.pause();

        vm.expectRevert();
        vm.prank(relayer);
        vault.withdraw(user2, 1000 * 1e6, keccak256("tx"), 1);
    }

    // ==================== View Functions ====================

    function test_CalculateFee() public view {
        uint256 fee = vault.calculateFee(10_000 * 1e6);
        assertEq(fee, 10 * 1e6); // 0.1%

        fee = vault.calculateFee(500 * 1e6);
        assertEq(fee, 1 * 1e6); // Min fee
    }

    function test_AvailableBalance() public {
        vm.prank(user1);
        vault.deposit(10_000 * 1e6);

        uint256 fees = vault.collectedFees();
        uint256 balance = usdc.balanceOf(address(vault));

        assertEq(vault.availableBalance(), balance - fees);
    }
}
