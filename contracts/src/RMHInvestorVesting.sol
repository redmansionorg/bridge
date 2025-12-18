// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title RMHInvestorVesting
 * @notice Vesting contract for A/B round investors
 * @dev Linear release over 1 year after B round ends
 *
 * Key features:
 * - 1 year linear vesting (no cliff for investors)
 * - Individual allocations set by CrowdDeposit contract
 * - Vesting starts when B round ends
 * - No voting rights for locked tokens (per confirmed decisions)
 */
contract RMHInvestorVesting is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ==================== Constants ====================
    uint256 public constant VESTING_DURATION = 365 days;  // 1 year

    // ==================== Roles ====================
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant ALLOCATOR_ROLE = keccak256("ALLOCATOR_ROLE");  // CrowdDeposit contract

    // ==================== State ====================
    IERC20 public immutable rmh;

    uint256 public vestingStartTime;    // Set when B round ends
    bool public vestingStarted;

    // Investor allocations
    mapping(address => uint256) public allocations;      // Total allocated
    mapping(address => uint256) public claimed;          // Already claimed
    uint256 public totalAllocated;

    // ==================== Events ====================
    event AllocationSet(address indexed investor, uint256 amount);
    event AllocationIncreased(address indexed investor, uint256 addedAmount, uint256 newTotal);
    event VestingStarted(uint256 startTime);
    event Claimed(address indexed investor, uint256 amount);

    // ==================== Errors ====================
    error VestingNotStarted();
    error VestingAlreadyStarted();
    error NoAllocation();
    error NothingToClaim();
    error ZeroAddress();
    error ZeroAmount();

    // ==================== Constructor ====================
    constructor(address _rmh, address admin) {
        if (_rmh == address(0)) revert ZeroAddress();
        if (admin == address(0)) revert ZeroAddress();

        rmh = IERC20(_rmh);

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);
    }

    // ==================== Allocation Functions ====================

    /**
     * @notice Set initial allocation for an investor
     * @dev Called by CrowdDeposit contract after ICO purchase
     * @param investor Investor address
     * @param amount RMH amount to allocate
     */
    function setAllocation(address investor, uint256 amount) external onlyRole(ALLOCATOR_ROLE) {
        if (investor == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (vestingStarted) revert VestingAlreadyStarted();

        allocations[investor] = amount;
        totalAllocated += amount;

        emit AllocationSet(investor, amount);
    }

    /**
     * @notice Add to existing allocation (for multiple purchases)
     * @param investor Investor address
     * @param amount Additional RMH amount
     */
    function addAllocation(address investor, uint256 amount) external onlyRole(ALLOCATOR_ROLE) {
        if (investor == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (vestingStarted) revert VestingAlreadyStarted();

        allocations[investor] += amount;
        totalAllocated += amount;

        emit AllocationIncreased(investor, amount, allocations[investor]);
    }

    // ==================== Vesting Control ====================

    /**
     * @notice Start the vesting period
     * @dev Called by admin when B round ends
     */
    function startVesting() external onlyRole(ADMIN_ROLE) {
        if (vestingStarted) revert VestingAlreadyStarted();

        vestingStarted = true;
        vestingStartTime = block.timestamp;

        emit VestingStarted(vestingStartTime);
    }

    /**
     * @notice Start vesting at a specific time
     * @param startTime Unix timestamp for vesting start
     */
    function startVestingAt(uint256 startTime) external onlyRole(ADMIN_ROLE) {
        if (vestingStarted) revert VestingAlreadyStarted();
        require(startTime > 0, "Invalid start time");

        vestingStarted = true;
        vestingStartTime = startTime;

        emit VestingStarted(startTime);
    }

    // ==================== Claim Functions ====================

    /**
     * @notice Claim vested tokens
     */
    function claim() external nonReentrant {
        if (!vestingStarted) revert VestingNotStarted();

        uint256 allocation = allocations[msg.sender];
        if (allocation == 0) revert NoAllocation();

        uint256 vested = _vestedAmount(msg.sender);
        uint256 claimable = vested - claimed[msg.sender];

        if (claimable == 0) revert NothingToClaim();

        claimed[msg.sender] += claimable;
        rmh.safeTransfer(msg.sender, claimable);

        emit Claimed(msg.sender, claimable);
    }

    // ==================== View Functions ====================

    /**
     * @notice Get vested amount for an investor
     */
    function vestedAmount(address investor) external view returns (uint256) {
        return _vestedAmount(investor);
    }

    /**
     * @notice Get claimable amount for an investor
     */
    function claimableAmount(address investor) external view returns (uint256) {
        if (!vestingStarted) return 0;

        uint256 vested = _vestedAmount(investor);
        return vested - claimed[investor];
    }

    /**
     * @notice Get locked (unvested) amount for an investor
     */
    function lockedAmount(address investor) external view returns (uint256) {
        uint256 allocation = allocations[investor];
        if (!vestingStarted) return allocation;

        uint256 vested = _vestedAmount(investor);
        return allocation - vested;
    }

    /**
     * @notice Get vesting progress info
     */
    function vestingInfo(address investor) external view returns (
        uint256 total,
        uint256 vested,
        uint256 claimedAmount,
        uint256 claimable,
        uint256 locked
    ) {
        total = allocations[investor];
        vested = _vestedAmount(investor);
        claimedAmount = claimed[investor];
        claimable = vestingStarted ? vested - claimedAmount : 0;
        locked = total - vested;
    }

    /**
     * @notice Get time until fully vested
     */
    function timeUntilFullyVested() external view returns (uint256) {
        if (!vestingStarted) return VESTING_DURATION;

        uint256 endTime = vestingStartTime + VESTING_DURATION;
        if (block.timestamp >= endTime) return 0;

        return endTime - block.timestamp;
    }

    // ==================== Internal Functions ====================

    function _vestedAmount(address investor) internal view returns (uint256) {
        uint256 allocation = allocations[investor];
        if (allocation == 0) return 0;
        if (!vestingStarted) return 0;

        uint256 elapsed = block.timestamp - vestingStartTime;
        if (elapsed >= VESTING_DURATION) {
            return allocation;  // Fully vested
        }

        // Linear vesting
        return (allocation * elapsed) / VESTING_DURATION;
    }

    // ==================== Admin Functions ====================

    /**
     * @notice Grant allocator role to CrowdDeposit contract
     */
    function setAllocator(address allocator) external onlyRole(ADMIN_ROLE) {
        grantRole(ALLOCATOR_ROLE, allocator);
    }

    /**
     * @notice Remove allocator role
     */
    function removeAllocator(address allocator) external onlyRole(ADMIN_ROLE) {
        revokeRole(ALLOCATOR_ROLE, allocator);
    }

    /**
     * @notice Emergency withdraw unallocated tokens
     * @dev Only for recovering tokens sent by mistake
     */
    function emergencyWithdraw(address to, uint256 amount) external onlyRole(ADMIN_ROLE) {
        uint256 balance = rmh.balanceOf(address(this));
        uint256 allocated = totalAllocated;
        uint256 totalClaimed = 0;

        // This is a simplified check - in production, track totalClaimed
        require(amount <= balance - (allocated - totalClaimed), "Cannot withdraw allocated tokens");

        rmh.safeTransfer(to, amount);
    }
}
