// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title ArbUsdcVault
 * @notice USDC vault on Arbitrum for cross-chain bridge to RMC
 * @dev Lock USDC here, mint USDR on RMC chain
 *
 * Key features:
 * - USDC deposit with configurable fees
 * - Multi-sig withdrawal verification
 * - Refund mechanism for failed cross-chain
 * - Pausable for emergency
 */
contract ArbUsdcVault is AccessControl, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    // ==================== Roles ====================
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // ==================== State ====================
    IERC20 public immutable usdc;

    // Deposit tracking
    uint256 public depositNonce;
    mapping(uint256 => bool) public processedDeposits;  // Processed on RMC
    mapping(uint256 => bool) public refundedDeposits;   // Refunded on Arbitrum

    // Multi-sig configuration
    uint256 public requiredSignatures;
    uint256 public totalRelayers;

    // Fee configuration
    uint256 public bridgeFeeRate;      // Fee rate in basis points (1 = 0.01%)
    uint256 public minBridgeFee;       // Minimum fee amount
    uint256 public collectedFees;      // Accumulated fees

    // Bridge accounting (should match USDR.totalSupply() on RMC)
    uint256 public totalBridgedAmount; // Net bridged = deposits - withdrawals

    // Withdrawal tracking (for reverse bridge: USDR burn -> USDC unlock)
    mapping(bytes32 => bool) public processedWithdrawals;

    // ==================== Structs ====================
    struct DepositInfo {
        address depositor;
        uint256 amount;        // Net amount after fee
        uint256 fee;
        uint256 timestamp;
        bool processed;
        bool refunded;
    }
    mapping(uint256 => DepositInfo) public deposits;

    // ==================== Events ====================
    event Deposited(
        address indexed depositor,
        uint256 netAmount,
        uint256 indexed nonce,
        uint256 timestamp,
        uint256 fee
    );
    event WithdrawalProcessed(
        address indexed recipient,
        uint256 amount,
        bytes32 indexed rmcTxHash,
        uint256 indexed rmcNonce
    );
    event Refunded(
        address indexed user,
        uint256 amount,
        uint256 indexed nonce
    );
    event DepositMarkedProcessed(uint256 indexed nonce);
    event FeeConfigUpdated(uint256 feeRate, uint256 minFee);
    event RelayerConfigUpdated(uint256 required, uint256 total);
    event FeesWithdrawn(address indexed to, uint256 amount);
    event ExcessWithdrawn(address indexed to, uint256 amount);

    // ==================== Errors ====================
    error InvalidUsdcAddress();
    error ZeroAmount();
    error AmountTooLow(uint256 amount, uint256 minRequired);
    error AlreadyProcessed(uint256 nonce);
    error AlreadyRefunded(uint256 nonce);
    error NotProcessedCannotRefund(uint256 nonce);
    error DepositNotFound(uint256 nonce);
    error InsufficientSignatures(uint256 provided, uint256 required);
    error InvalidSigner(address signer);
    error DuplicateSignature(address signer);
    error WithdrawalAlreadyProcessed(bytes32 withdrawalId);
    error InsufficientFees(uint256 requested, uint256 available);
    error FeeRateTooHigh(uint256 rate);
    error RefundOnlyWhenPaused();
    error NoExcessToWithdraw();

    // ==================== Constructor ====================
    constructor(address _usdc, address admin) {
        if (_usdc == address(0)) revert InvalidUsdcAddress();

        usdc = IERC20(_usdc);

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);

        // Default: 1/1 for MVP
        requiredSignatures = 1;
        totalRelayers = 1;

        // Default fees: 0.1% with 1 USDC minimum
        bridgeFeeRate = 10;      // 0.1%
        minBridgeFee = 1e6;      // 1 USDC (6 decimals)
    }

    // ==================== Deposit Functions ====================

    /**
     * @notice Deposit USDC to bridge to RMC chain
     * @param amount Amount of USDC to deposit
     * @return nonce The deposit nonce for tracking
     */
    function deposit(uint256 amount) external nonReentrant whenNotPaused returns (uint256 nonce) {
        if (amount == 0) revert ZeroAmount();

        // Calculate fee
        uint256 fee = (amount * bridgeFeeRate) / 10000;
        if (fee < minBridgeFee) {
            fee = minBridgeFee;
        }

        // Ensure amount covers fee
        if (amount <= fee) {
            revert AmountTooLow(amount, fee + 1);
        }

        uint256 netAmount = amount - fee;

        // Transfer USDC from user
        usdc.safeTransferFrom(msg.sender, address(this), amount);

        // Track fee
        collectedFees += fee;

        // Record deposit
        nonce = depositNonce++;
        deposits[nonce] = DepositInfo({
            depositor: msg.sender,
            amount: netAmount,
            fee: fee,
            timestamp: block.timestamp,
            processed: false,
            refunded: false
        });

        // Update bridge accounting
        totalBridgedAmount += netAmount;

        emit Deposited(msg.sender, netAmount, nonce, block.timestamp, fee);
    }

    /**
     * @notice Mark a deposit as processed on RMC (called by relayer)
     * @param nonce Deposit nonce to mark
     */
    function markDepositProcessed(uint256 nonce) external onlyRole(RELAYER_ROLE) {
        if (deposits[nonce].depositor == address(0)) revert DepositNotFound(nonce);
        if (processedDeposits[nonce]) revert AlreadyProcessed(nonce);
        if (refundedDeposits[nonce]) revert AlreadyRefunded(nonce);

        processedDeposits[nonce] = true;
        deposits[nonce].processed = true;

        emit DepositMarkedProcessed(nonce);
    }

    // ==================== Withdrawal Functions (Reverse Bridge) ====================

    /**
     * @notice Process withdrawal with multi-sig verification
     * @dev Called when user burns USDR on RMC to unlock USDC here
     * @param recipient Address to receive USDC
     * @param amount Amount to withdraw
     * @param rmcTxHash Transaction hash of USDR burn on RMC
     * @param rmcNonce Nonce from RMC burn event
     * @param signatures Relayer signatures
     */
    function withdrawWithSignatures(
        address recipient,
        uint256 amount,
        bytes32 rmcTxHash,
        uint256 rmcNonce,
        bytes[] calldata signatures
    ) external nonReentrant whenNotPaused {
        // 1. Check signature count
        if (signatures.length < requiredSignatures) {
            revert InsufficientSignatures(signatures.length, requiredSignatures);
        }

        // 2. Build withdrawal ID for anti-replay
        bytes32 withdrawalId = keccak256(abi.encodePacked(rmcTxHash, rmcNonce));
        if (processedWithdrawals[withdrawalId]) {
            revert WithdrawalAlreadyProcessed(withdrawalId);
        }

        // 3. Build message hash
        bytes32 messageHash = keccak256(abi.encodePacked(
            block.chainid,
            address(this),
            recipient,
            amount,
            rmcTxHash,
            rmcNonce
        ));
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        // 4. Verify signatures
        address[] memory signers = new address[](signatures.length);
        for (uint256 i = 0; i < signatures.length; i++) {
            address signer = ethSignedHash.recover(signatures[i]);

            // Must be authorized relayer
            if (!hasRole(RELAYER_ROLE, signer)) {
                revert InvalidSigner(signer);
            }

            // Check for duplicates
            for (uint256 j = 0; j < i; j++) {
                if (signers[j] == signer) {
                    revert DuplicateSignature(signer);
                }
            }
            signers[i] = signer;
        }

        // 5. Mark as processed
        processedWithdrawals[withdrawalId] = true;

        // 6. Update bridge accounting
        totalBridgedAmount -= amount;

        // 7. Transfer USDC
        usdc.safeTransfer(recipient, amount);

        emit WithdrawalProcessed(recipient, amount, rmcTxHash, rmcNonce);
    }

    /**
     * @notice Simple withdrawal for 1/1 configuration
     * @dev Only works when requiredSignatures == 1
     */
    function withdraw(
        address recipient,
        uint256 amount,
        bytes32 rmcTxHash,
        uint256 rmcNonce
    ) external onlyRole(RELAYER_ROLE) nonReentrant whenNotPaused {
        require(requiredSignatures == 1, "Use withdrawWithSignatures for multi-sig");

        bytes32 withdrawalId = keccak256(abi.encodePacked(rmcTxHash, rmcNonce));
        if (processedWithdrawals[withdrawalId]) {
            revert WithdrawalAlreadyProcessed(withdrawalId);
        }

        processedWithdrawals[withdrawalId] = true;
        totalBridgedAmount -= amount;
        usdc.safeTransfer(recipient, amount);

        emit WithdrawalProcessed(recipient, amount, rmcTxHash, rmcNonce);
    }

    // ==================== Refund Functions ====================

    /**
     * @notice Refund a deposit that was not processed on RMC
     * @dev Only callable when contract is paused (emergency situation)
     * @param nonce Deposit nonce to refund
     * @param signatures Relayer signatures authorizing refund
     */
    function refundWithSignatures(
        uint256 nonce,
        bytes[] calldata signatures
    ) external nonReentrant {
        // Only allow refunds when paused
        if (!paused()) revert RefundOnlyWhenPaused();

        DepositInfo storage dep = deposits[nonce];
        if (dep.depositor == address(0)) revert DepositNotFound(nonce);
        if (refundedDeposits[nonce]) revert AlreadyRefunded(nonce);
        if (processedDeposits[nonce]) revert AlreadyProcessed(nonce);

        // Check signature count
        if (signatures.length < requiredSignatures) {
            revert InsufficientSignatures(signatures.length, requiredSignatures);
        }

        // Build message hash
        bytes32 messageHash = keccak256(abi.encodePacked(
            block.chainid,
            address(this),
            "REFUND",
            dep.depositor,
            dep.amount,
            nonce
        ));
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        // Verify signatures
        address[] memory signers = new address[](signatures.length);
        for (uint256 i = 0; i < signatures.length; i++) {
            address signer = ethSignedHash.recover(signatures[i]);

            if (!hasRole(RELAYER_ROLE, signer)) {
                revert InvalidSigner(signer);
            }

            for (uint256 j = 0; j < i; j++) {
                if (signers[j] == signer) {
                    revert DuplicateSignature(signer);
                }
            }
            signers[i] = signer;
        }

        // Mark as refunded
        refundedDeposits[nonce] = true;
        dep.refunded = true;

        // Refund full amount (including fee) back to depositor
        uint256 refundAmount = dep.amount + dep.fee;
        collectedFees -= dep.fee;  // Return fee to user
        totalBridgedAmount -= dep.amount;  // USDR was never minted

        usdc.safeTransfer(dep.depositor, refundAmount);

        emit Refunded(dep.depositor, refundAmount, nonce);
    }

    /**
     * @notice Simple refund for 1/1 configuration
     */
    function refund(uint256 nonce) external onlyRole(RELAYER_ROLE) nonReentrant {
        if (!paused()) revert RefundOnlyWhenPaused();
        require(requiredSignatures == 1, "Use refundWithSignatures for multi-sig");

        DepositInfo storage dep = deposits[nonce];
        if (dep.depositor == address(0)) revert DepositNotFound(nonce);
        if (refundedDeposits[nonce]) revert AlreadyRefunded(nonce);
        if (processedDeposits[nonce]) revert AlreadyProcessed(nonce);

        refundedDeposits[nonce] = true;
        dep.refunded = true;

        uint256 refundAmount = dep.amount + dep.fee;
        collectedFees -= dep.fee;
        totalBridgedAmount -= dep.amount;  // USDR was never minted

        usdc.safeTransfer(dep.depositor, refundAmount);

        emit Refunded(dep.depositor, refundAmount, nonce);
    }

    // ==================== View Functions ====================

    /**
     * @notice Get deposit info by nonce
     */
    function getDeposit(uint256 nonce) external view returns (
        address depositor,
        uint256 amount,
        uint256 fee,
        uint256 timestamp,
        bool processed,
        bool refunded
    ) {
        DepositInfo storage dep = deposits[nonce];
        return (
            dep.depositor,
            dep.amount,
            dep.fee,
            dep.timestamp,
            dep.processed,
            dep.refunded
        );
    }

    /**
     * @notice Calculate fee for a given amount
     */
    function calculateFee(uint256 amount) external view returns (uint256) {
        uint256 fee = (amount * bridgeFeeRate) / 10000;
        return fee < minBridgeFee ? minBridgeFee : fee;
    }

    /**
     * @notice Get vault's USDC balance (excluding collected fees)
     */
    function availableBalance() external view returns (uint256) {
        return usdc.balanceOf(address(this)) - collectedFees;
    }

    // ==================== Admin Functions ====================

    /**
     * @notice Update fee configuration
     * @param _feeRate Fee rate in basis points (100 = 1%, max 1000 = 10%)
     * @param _minFee Minimum fee in USDC (6 decimals)
     */
    function setFeeConfig(uint256 _feeRate, uint256 _minFee) external onlyRole(ADMIN_ROLE) {
        if (_feeRate > 1000) revert FeeRateTooHigh(_feeRate);

        bridgeFeeRate = _feeRate;
        minBridgeFee = _minFee;

        emit FeeConfigUpdated(_feeRate, _minFee);
    }

    /**
     * @notice Update multi-sig configuration
     */
    function updateRelayerConfig(uint256 _required, uint256 _total) external onlyRole(ADMIN_ROLE) {
        require(_required > 0, "Required must be > 0");
        require(_required <= _total, "Required must be <= total");

        requiredSignatures = _required;
        totalRelayers = _total;

        emit RelayerConfigUpdated(_required, _total);
    }

    /**
     * @notice Withdraw collected fees
     * @param to Recipient address (e.g., treasury or relayer gas fund)
     * @param amount Amount to withdraw
     */
    function withdrawFees(address to, uint256 amount) external onlyRole(ADMIN_ROLE) {
        if (amount > collectedFees) {
            revert InsufficientFees(amount, collectedFees);
        }

        collectedFees -= amount;
        usdc.safeTransfer(to, amount);

        emit FeesWithdrawn(to, amount);
    }

    /**
     * @notice Withdraw excess USDC that exceeds totalBridgedAmount (for accidental deposits)
     * @dev excess = vaultBalance - collectedFees - totalBridgedAmount
     *      This ensures 1:1 collateral backing is always maintained
     *      totalBridgedAmount should match USDR.totalSupply() on RMC chain
     * @param to Recipient address
     */
    function withdrawExcess(address to) external onlyRole(ADMIN_ROLE) nonReentrant {
        uint256 vaultBalance = usdc.balanceOf(address(this));

        // Available for collateral = balance - fees
        uint256 availableForCollateral = vaultBalance - collectedFees;

        // Excess = available - what's needed for bridge backing
        if (availableForCollateral <= totalBridgedAmount) {
            revert NoExcessToWithdraw();
        }

        uint256 excess = availableForCollateral - totalBridgedAmount;
        usdc.safeTransfer(to, excess);

        emit ExcessWithdrawn(to, excess);
    }

    /**
     * @notice Add a relayer
     */
    function addRelayer(address relayer) external onlyRole(ADMIN_ROLE) {
        grantRole(RELAYER_ROLE, relayer);
    }

    /**
     * @notice Remove a relayer
     */
    function removeRelayer(address relayer) external onlyRole(ADMIN_ROLE) {
        revokeRole(RELAYER_ROLE, relayer);
    }

    /**
     * @notice Replace all relayers (for key rotation)
     */
    function replaceRelayers(
        address[] calldata oldRelayers,
        address[] calldata newRelayers
    ) external onlyRole(ADMIN_ROLE) {
        for (uint256 i = 0; i < oldRelayers.length; i++) {
            revokeRole(RELAYER_ROLE, oldRelayers[i]);
        }
        for (uint256 i = 0; i < newRelayers.length; i++) {
            grantRole(RELAYER_ROLE, newRelayers[i]);
        }
    }

    // ==================== Pausable ====================

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }
}
