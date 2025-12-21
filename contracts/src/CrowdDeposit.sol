// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

/**
 * @title CrowdDeposit
 * @notice ICO contract for RMC A/B funding rounds
 * @dev Deployed on Arbitrum, accepts USDC
 *
 * Key features:
 * - Two rounds: A round (1 USDC = 20 RMH) and B round (configurable rate)
 * - Fund split: 40% to Liquidity wallet, 60% to Treasury
 * - Per-round caps and per-user limits
 * - Whitelist support (optional)
 * - Integration with RMHInvestorVesting
 *
 * Flow:
 * 1. User deposits USDC
 * 2. 40% goes to Liquidity wallet (for cross-chain bridge backing)
 * 3. 60% goes to Treasury (Safe multisig)
 * 4. RMH allocation recorded in InvestorVesting contract
 */
contract CrowdDeposit is AccessControl, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    // ==================== Roles ====================
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // ==================== Enums ====================
    enum Round { None, A, B }

    // ==================== State ====================
    IERC20 public immutable usdc;
    address public liquidity;       // Liquidity wallet (40% of ICO funds)
    address public treasury;        // Treasury wallet (60% of ICO funds)

    // Current round
    Round public currentRound;
    bool public roundActive;

    // Round configurations
    struct RoundConfig {
        uint256 rate;               // RMH per USDC (scaled by 1e18)
        uint256 cap;                // Total USDC cap for round
        uint256 minDeposit;         // Minimum deposit per tx
        uint256 maxDeposit;         // Maximum deposit per user (total)
        uint256 raised;             // Total USDC raised
        bool whitelistRequired;     // Whether whitelist is required
    }

    mapping(Round => RoundConfig) public roundConfigs;

    // User tracking
    mapping(Round => mapping(address => uint256)) public userDeposits;  // USDC deposited per round
    mapping(Round => mapping(address => uint256)) public userRmhAllocated;  // RMH allocated per round

    // Whitelist
    mapping(address => bool) public whitelisted;

    // Fund split (basis points)
    uint256 public constant LIQUIDITY_SHARE_BPS = 4000;  // 40% to liquidity
    uint256 public constant TREASURY_SHARE_BPS = 6000;   // 60% to treasury

    // Vesting contract reference
    address public investorVesting;

    // ==================== Events ====================
    event RoundStarted(Round indexed round, uint256 rate, uint256 cap);
    event RoundEnded(Round indexed round, uint256 totalRaised);
    event Deposited(
        address indexed user,
        Round indexed round,
        uint256 usdcAmount,
        uint256 rmhAmount,
        uint256 liquidityAmount,
        uint256 treasuryAmount
    );
    event WhitelistUpdated(address indexed user, bool status);
    event ConfigUpdated(Round indexed round);
    event VestingAddressUpdated(address indexed vestingContract);

    // ==================== Errors ====================
    error RoundNotActive();
    error RoundAlreadyActive();
    error InvalidRound();
    error RoundCapReached(uint256 remaining);
    error BelowMinDeposit(uint256 amount, uint256 min);
    error ExceedsMaxDeposit(uint256 total, uint256 max);
    error NotWhitelisted();
    error ZeroAddress();
    error ZeroAmount();
    error InvalidRate();
    error VestingNotSet();

    // ==================== Constructor ====================
    constructor(
        address _usdc,
        address _liquidity,
        address _treasury,
        address admin
    ) {
        if (_usdc == address(0)) revert ZeroAddress();
        if (_liquidity == address(0)) revert ZeroAddress();
        if (_treasury == address(0)) revert ZeroAddress();
        if (admin == address(0)) revert ZeroAddress();

        usdc = IERC20(_usdc);
        liquidity = _liquidity;
        treasury = _treasury;

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);

        // Default A round config: 1 USDC = 20 RMH, target $1M
        roundConfigs[Round.A] = RoundConfig({
            rate: 20 * 1e18,        // 20 RMH per USDC
            cap: 1_000_000 * 1e6,   // $1M cap
            minDeposit: 100 * 1e6,  // $100 minimum
            maxDeposit: 50_000 * 1e6,  // $50K max per user
            raised: 0,
            whitelistRequired: true  // Whitelist for A round
        });

        // Default B round config: 1 USDC = 2 RMH, target $10M
        roundConfigs[Round.B] = RoundConfig({
            rate: 2 * 1e18,         // 2 RMH per USDC
            cap: 10_000_000 * 1e6,  // $10M cap
            minDeposit: 100 * 1e6,  // $100 minimum
            maxDeposit: 100_000 * 1e6,  // $100K max per user
            raised: 0,
            whitelistRequired: false // Public B round
        });

        currentRound = Round.None;
    }

    // ==================== Deposit Function ====================

    /**
     * @notice Deposit USDC to participate in ICO
     * @param amount USDC amount to deposit
     */
    function deposit(uint256 amount) external nonReentrant whenNotPaused {
        if (!roundActive) revert RoundNotActive();
        if (amount == 0) revert ZeroAmount();
        if (investorVesting == address(0)) revert VestingNotSet();

        RoundConfig storage config = roundConfigs[currentRound];

        // Check whitelist
        if (config.whitelistRequired && !whitelisted[msg.sender]) {
            revert NotWhitelisted();
        }

        // Check minimum
        if (amount < config.minDeposit) {
            revert BelowMinDeposit(amount, config.minDeposit);
        }

        // Check user max
        uint256 newTotal = userDeposits[currentRound][msg.sender] + amount;
        if (newTotal > config.maxDeposit) {
            revert ExceedsMaxDeposit(newTotal, config.maxDeposit);
        }

        // Check round cap
        if (config.raised + amount > config.cap) {
            revert RoundCapReached(config.cap - config.raised);
        }

        // Calculate RMH allocation
        uint256 rmhAmount = (amount * config.rate) / 1e6;  // Adjust for USDC 6 decimals

        // Calculate fund split
        uint256 liquidityAmount = (amount * LIQUIDITY_SHARE_BPS) / 10000;
        uint256 treasuryAmount = amount - liquidityAmount;

        // Transfer USDC from user
        usdc.safeTransferFrom(msg.sender, address(this), amount);

        // Split funds
        usdc.safeTransfer(liquidity, liquidityAmount);
        usdc.safeTransfer(treasury, treasuryAmount);

        // Update state
        config.raised += amount;
        userDeposits[currentRound][msg.sender] = newTotal;
        userRmhAllocated[currentRound][msg.sender] += rmhAmount;

        // Record allocation in vesting contract
        _recordVestingAllocation(msg.sender, rmhAmount);

        emit Deposited(msg.sender, currentRound, amount, rmhAmount, liquidityAmount, treasuryAmount);
    }

    // ==================== Internal Functions ====================

    function _recordVestingAllocation(address user, uint256 rmhAmount) internal {
        // Call vesting contract to add allocation
        // Using a simple interface - in production, use a proper interface
        (bool success, ) = investorVesting.call(
            abi.encodeWithSignature("addAllocation(address,uint256)", user, rmhAmount)
        );

        // If first allocation for user, try setAllocation instead
        if (!success) {
            (success, ) = investorVesting.call(
                abi.encodeWithSignature("setAllocation(address,uint256)", user, rmhAmount)
            );
        }

        require(success, "Vesting allocation failed");
    }

    // ==================== View Functions ====================

    /**
     * @notice Get user's deposit info for current round
     */
    function getUserInfo(address user) external view returns (
        uint256 deposited,
        uint256 rmhAllocated,
        uint256 remainingAllowance
    ) {
        deposited = userDeposits[currentRound][user];
        rmhAllocated = userRmhAllocated[currentRound][user];

        RoundConfig storage config = roundConfigs[currentRound];
        remainingAllowance = config.maxDeposit > deposited ? config.maxDeposit - deposited : 0;
    }

    /**
     * @notice Get user's deposit info for specific round
     */
    function getUserInfoForRound(address user, Round round) external view returns (
        uint256 deposited,
        uint256 rmhAllocated
    ) {
        deposited = userDeposits[round][user];
        rmhAllocated = userRmhAllocated[round][user];
    }

    /**
     * @notice Get current round progress
     */
    function getRoundProgress() external view returns (
        Round round,
        uint256 raised,
        uint256 cap,
        uint256 remaining,
        bool active
    ) {
        round = currentRound;
        RoundConfig storage config = roundConfigs[currentRound];
        raised = config.raised;
        cap = config.cap;
        remaining = cap > raised ? cap - raised : 0;
        active = roundActive;
    }

    /**
     * @notice Calculate RMH amount for given USDC amount
     */
    function calculateRmhAmount(uint256 usdcAmount) external view returns (uint256) {
        RoundConfig storage config = roundConfigs[currentRound];
        return (usdcAmount * config.rate) / 1e6;
    }

    /**
     * @notice Check if user is eligible to participate
     */
    function isEligible(address user) external view returns (bool) {
        if (!roundActive) return false;

        RoundConfig storage config = roundConfigs[currentRound];
        if (config.whitelistRequired && !whitelisted[user]) return false;
        if (userDeposits[currentRound][user] >= config.maxDeposit) return false;

        return true;
    }

    // ==================== Admin Functions ====================

    /**
     * @notice Start a funding round
     */
    function startRound(Round round) external onlyRole(ADMIN_ROLE) {
        if (round == Round.None) revert InvalidRound();
        if (roundActive) revert RoundAlreadyActive();

        currentRound = round;
        roundActive = true;

        RoundConfig storage config = roundConfigs[round];
        emit RoundStarted(round, config.rate, config.cap);
    }

    /**
     * @notice End current round
     */
    function endRound() external onlyRole(ADMIN_ROLE) {
        if (!roundActive) revert RoundNotActive();

        roundActive = false;
        RoundConfig storage config = roundConfigs[currentRound];

        emit RoundEnded(currentRound, config.raised);
    }

    /**
     * @notice Update round configuration
     * @dev Can only update rounds that haven't started or already ended
     */
    function setRoundConfig(
        Round round,
        uint256 rate,
        uint256 cap,
        uint256 minDeposit,
        uint256 maxDeposit,
        bool whitelistRequired
    ) external onlyRole(ADMIN_ROLE) {
        if (round == Round.None) revert InvalidRound();
        if (rate == 0) revert InvalidRate();

        // Can't change config while round is active
        require(!(roundActive && currentRound == round), "Cannot change active round");

        roundConfigs[round] = RoundConfig({
            rate: rate,
            cap: cap,
            minDeposit: minDeposit,
            maxDeposit: maxDeposit,
            raised: roundConfigs[round].raised,  // Preserve raised amount
            whitelistRequired: whitelistRequired
        });

        emit ConfigUpdated(round);
    }

    /**
     * @notice Set investor vesting contract address
     */
    function setInvestorVesting(address _vestingContract) external onlyRole(ADMIN_ROLE) {
        if (_vestingContract == address(0)) revert ZeroAddress();
        investorVesting = _vestingContract;
        emit VestingAddressUpdated(_vestingContract);
    }

    /**
     * @notice Update liquidity wallet address
     */
    function setLiquidity(address _liquidity) external onlyRole(ADMIN_ROLE) {
        if (_liquidity == address(0)) revert ZeroAddress();
        liquidity = _liquidity;
    }

    /**
     * @notice Update treasury address
     */
    function setTreasury(address _treasury) external onlyRole(ADMIN_ROLE) {
        if (_treasury == address(0)) revert ZeroAddress();
        treasury = _treasury;
    }

    // ==================== Whitelist Functions ====================

    /**
     * @notice Add address to whitelist
     */
    function addToWhitelist(address user) external onlyRole(ADMIN_ROLE) {
        whitelisted[user] = true;
        emit WhitelistUpdated(user, true);
    }

    /**
     * @notice Remove address from whitelist
     */
    function removeFromWhitelist(address user) external onlyRole(ADMIN_ROLE) {
        whitelisted[user] = false;
        emit WhitelistUpdated(user, false);
    }

    /**
     * @notice Batch add to whitelist
     */
    function addToWhitelistBatch(address[] calldata users) external onlyRole(ADMIN_ROLE) {
        for (uint256 i = 0; i < users.length; i++) {
            whitelisted[users[i]] = true;
            emit WhitelistUpdated(users[i], true);
        }
    }

    /**
     * @notice Batch remove from whitelist
     */
    function removeFromWhitelistBatch(address[] calldata users) external onlyRole(ADMIN_ROLE) {
        for (uint256 i = 0; i < users.length; i++) {
            whitelisted[users[i]] = false;
            emit WhitelistUpdated(users[i], false);
        }
    }

    // ==================== Pausable ====================

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    // ==================== Emergency ====================

    /**
     * @notice Emergency withdraw stuck tokens
     * @dev Only for recovering tokens sent by mistake
     */
    function emergencyWithdraw(
        address token,
        address to,
        uint256 amount
    ) external onlyRole(ADMIN_ROLE) {
        IERC20(token).safeTransfer(to, amount);
    }
}
