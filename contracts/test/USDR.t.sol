// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/USDR.sol";

contract USDRTest is Test {
    USDR public usdr;

    address public admin = address(0x1);
    address public relayer = address(0x2);
    address public user1 = address(0x3);
    address public user2 = address(0x4);

    uint256 public relayerPrivateKey = 0xA11CE;
    address public relayerSigner;

    function setUp() public {
        relayerSigner = vm.addr(relayerPrivateKey);

        vm.startPrank(admin);
        usdr = new USDR(admin);
        usdr.addRelayer(relayer);
        usdr.addRelayer(relayerSigner);
        vm.stopPrank();
    }

    // ==================== Basic Tests ====================

    function test_Decimals() public view {
        assertEq(usdr.decimals(), 6);
    }

    function test_Name() public view {
        assertEq(usdr.name(), "USD RMC");
    }

    function test_Symbol() public view {
        assertEq(usdr.symbol(), "USDR");
    }

    function test_InitialSupply() public view {
        assertEq(usdr.totalSupply(), 0);
    }

    // ==================== Mint Tests ====================

    function test_SimpleMint() public {
        vm.prank(relayer);
        usdr.mint(user1, 1000 * 1e6);

        assertEq(usdr.balanceOf(user1), 1000 * 1e6);
    }

    function test_SimpleMint_OnlyRelayer() public {
        vm.expectRevert();
        vm.prank(user1);
        usdr.mint(user1, 1000 * 1e6);
    }

    function test_MintWithSignatures() public {
        uint256 amount = 1000 * 1e6;
        bytes32 sourceChain = keccak256("arbitrum");
        bytes32 sourceTxHash = keccak256("tx123");
        uint256 sourceNonce = 1;

        // Build message hash
        bytes32 messageHash = keccak256(
            abi.encodePacked(block.chainid, address(usdr), user1, amount, sourceChain, sourceTxHash, sourceNonce)
        );
        bytes32 ethSignedHash = MessageHashUtils.toEthSignedMessageHash(messageHash);

        // Sign with relayer
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(relayerPrivateKey, ethSignedHash);
        bytes memory signature = abi.encodePacked(r, s, v);

        bytes[] memory signatures = new bytes[](1);
        signatures[0] = signature;

        // Execute mint
        usdr.mintWithSignatures(user1, amount, sourceChain, sourceTxHash, sourceNonce, signatures);

        assertEq(usdr.balanceOf(user1), amount);
    }

    function test_MintWithSignatures_ReplayProtection() public {
        uint256 amount = 1000 * 1e6;
        bytes32 sourceChain = keccak256("arbitrum");
        bytes32 sourceTxHash = keccak256("tx123");
        uint256 sourceNonce = 1;

        bytes32 messageHash = keccak256(
            abi.encodePacked(block.chainid, address(usdr), user1, amount, sourceChain, sourceTxHash, sourceNonce)
        );
        bytes32 ethSignedHash = MessageHashUtils.toEthSignedMessageHash(messageHash);

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(relayerPrivateKey, ethSignedHash);
        bytes memory signature = abi.encodePacked(r, s, v);

        bytes[] memory signatures = new bytes[](1);
        signatures[0] = signature;

        // First mint succeeds
        usdr.mintWithSignatures(user1, amount, sourceChain, sourceTxHash, sourceNonce, signatures);

        // Second mint with same parameters fails
        vm.expectRevert();
        usdr.mintWithSignatures(user1, amount, sourceChain, sourceTxHash, sourceNonce, signatures);
    }

    // ==================== Mint Limit Tests ====================

    function test_SetMintLimits() public {
        vm.prank(admin);
        usdr.setMintLimits(1_000_000 * 1e6, 100_000 * 1e6);

        assertEq(usdr.dailyMintLimit(), 1_000_000 * 1e6);
        assertEq(usdr.singleMintLimit(), 100_000 * 1e6);
    }

    function test_SingleMintLimit() public {
        vm.prank(admin);
        usdr.setMintLimits(0, 100_000 * 1e6);

        // Should succeed under limit
        vm.prank(relayer);
        usdr.mint(user1, 100_000 * 1e6);

        // Should fail over limit
        vm.expectRevert();
        vm.prank(relayer);
        usdr.mint(user1, 100_001 * 1e6);
    }

    function test_DailyMintLimit() public {
        vm.prank(admin);
        usdr.setMintLimits(100_000 * 1e6, 0);

        // First mint
        vm.prank(relayer);
        usdr.mint(user1, 50_000 * 1e6);

        // Second mint (within limit)
        vm.prank(relayer);
        usdr.mint(user1, 50_000 * 1e6);

        // Third mint should fail (exceeds daily)
        vm.expectRevert();
        vm.prank(relayer);
        usdr.mint(user1, 1 * 1e6);
    }

    function test_DailyMintLimit_ResetNextDay() public {
        vm.prank(admin);
        usdr.setMintLimits(100_000 * 1e6, 0);

        vm.prank(relayer);
        usdr.mint(user1, 100_000 * 1e6);

        // Warp to next day
        vm.warp(block.timestamp + 1 days);

        // Should succeed (new day)
        vm.prank(relayer);
        usdr.mint(user1, 100_000 * 1e6);
    }

    // ==================== Pause Tests ====================

    function test_Pause() public {
        vm.prank(admin);
        usdr.pause();

        vm.expectRevert();
        vm.prank(relayer);
        usdr.mint(user1, 1000 * 1e6);
    }

    function test_Unpause() public {
        vm.prank(admin);
        usdr.pause();

        vm.prank(admin);
        usdr.unpause();

        vm.prank(relayer);
        usdr.mint(user1, 1000 * 1e6);

        assertEq(usdr.balanceOf(user1), 1000 * 1e6);
    }

    // ==================== ERC-3009 Tests ====================

    function test_TransferWithAuthorization() public {
        // First mint some tokens
        vm.prank(relayer);
        usdr.mint(user1, 1000 * 1e6);

        // Create authorization signature
        uint256 user1PrivateKey = 0xB0B;
        address user1Addr = vm.addr(user1PrivateKey);

        // Transfer minted tokens to user1Addr
        vm.prank(user1);
        usdr.transfer(user1Addr, 1000 * 1e6);

        uint256 value = 500 * 1e6;
        uint256 validAfter = 0;
        uint256 validBefore = block.timestamp + 1 hours;
        bytes32 nonce = keccak256("nonce1");

        bytes32 structHash = keccak256(
            abi.encode(
                usdr.TRANSFER_WITH_AUTHORIZATION_TYPEHASH(), user1Addr, user2, value, validAfter, validBefore, nonce
            )
        );

        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", usdr.DOMAIN_SEPARATOR(), structHash));

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(user1PrivateKey, digest);

        // Execute transfer
        vm.warp(block.timestamp + 1); // Ensure validAfter has passed
        usdr.transferWithAuthorization(user1Addr, user2, value, validAfter, validBefore, nonce, v, r, s);

        assertEq(usdr.balanceOf(user2), value);
        assertEq(usdr.balanceOf(user1Addr), 500 * 1e6);
    }

    // ==================== Role Tests ====================

    function test_AddRelayer() public {
        address newRelayer = address(0x5);

        vm.prank(admin);
        usdr.addRelayer(newRelayer);

        assertTrue(usdr.hasRole(usdr.RELAYER_ROLE(), newRelayer));
    }

    function test_RemoveRelayer() public {
        vm.prank(admin);
        usdr.removeRelayer(relayer);

        assertFalse(usdr.hasRole(usdr.RELAYER_ROLE(), relayer));
    }

    function test_ReplaceRelayers() public {
        address[] memory oldRelayers = new address[](1);
        oldRelayers[0] = relayer;

        address[] memory newRelayers = new address[](2);
        newRelayers[0] = address(0x5);
        newRelayers[1] = address(0x6);

        vm.prank(admin);
        usdr.replaceRelayers(oldRelayers, newRelayers);

        assertFalse(usdr.hasRole(usdr.RELAYER_ROLE(), relayer));
        assertTrue(usdr.hasRole(usdr.RELAYER_ROLE(), address(0x5)));
        assertTrue(usdr.hasRole(usdr.RELAYER_ROLE(), address(0x6)));
    }

    // ==================== Multi-sig Config Tests ====================

    function test_UpdateRelayerConfig() public {
        vm.prank(admin);
        usdr.updateRelayerConfig(2, 3);

        assertEq(usdr.requiredSignatures(), 2);
        assertEq(usdr.totalRelayers(), 3);
    }

    function test_SimpleMint_FailsWithMultiSig() public {
        vm.prank(admin);
        usdr.updateRelayerConfig(2, 3);

        vm.expectRevert("Use mintWithSignatures for multi-sig");
        vm.prank(relayer);
        usdr.mint(user1, 1000 * 1e6);
    }
}
