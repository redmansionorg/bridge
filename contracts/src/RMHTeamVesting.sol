// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title RMHTeamVesting
 * @notice Vesting contract for team members (developers + creators)
 * @dev 6-month cliff + 5-year linear vesting
 *
 * Key features:
 * - 6 month cliff (no tokens released during cliff)
 * - 5 year linear vesting after cliff
 * - Revocable allocations (for terminated team members)
 * - No voting rights for locked tokens
 *
 * Total allocation: 30% of RMH supply
 * - 20% for developers
 * - 10% for creators
 */
contract RMHTeamVesting is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ==================== Constants ====================
    uint256 public constant CLIFF_DURATION = 180 days;    // 6 months
    uint256 public constant VESTING_DURATION = 5 * 365 days;  // 5 years after cliff

    // ==================== Roles ====================
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

    // ==================== State ====================
    IERC20 public immutable rmh;

    uint256 public vestingStartTime;
    bool public vestingStarted;

    // Beneficiary tracking
    struct Beneficiary {
        uint256 allocation;     // Total allocated
        uint256 claimed;        // Already claimed
        bool revoked;           // Has allocation been revoked
        uint256 revokedTime;    // When revoked (for partial vesting)
    }

    mapping(address => Beneficiary) public beneficiaries;
    address[] public beneficiaryList;
    uint256 public totalAllocated;
    uint256 public totalRevoked;

    // ==================== Events ====================
    event BeneficiaryAdded(address indexed beneficiary, uint256 amount);
    event AllocationIncreased(address indexed beneficiary, uint256 addedAmount, uint256 newTotal);
    event VestingStarted(uint256 startTime);
    event Claimed(address indexed beneficiary, uint256 amount);
    event AllocationRevoked(address indexed beneficiary, uint256 unvestedAmount);

    // ==================== Errors ====================
    error VestingNotStarted();
    error VestingAlreadyStarted();
    error CliffNotEnded();
    error NoAllocation();
    error NothingToClaim();
    error ZeroAddress();
    error ZeroAmount();
    error AlreadyRevoked();
    error BeneficiaryExists();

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
     * @notice Add a new beneficiary
     * @param beneficiary Beneficiary address
     * @param amount RMH amount to allocate
     */
    function addBeneficiary(address beneficiary, uint256 amount) external onlyRole(ADMIN_ROLE) {
        if (beneficiary == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (beneficiaries[beneficiary].allocation > 0) revert BeneficiaryExists();

        beneficiaries[beneficiary] = Beneficiary({
            allocation: amount,
            claimed: 0,
            revoked: false,
            revokedTime: 0
        });

        beneficiaryList.push(beneficiary);
        totalAllocated += amount;

        emit BeneficiaryAdded(beneficiary, amount);
    }

    /**
     * @notice Add multiple beneficiaries at once
     * @param addresses Array of beneficiary addresses
     * @param amounts Array of RMH amounts
     */
    function addBeneficiaries(
        address[] calldata addresses,
        uint256[] calldata amounts
    ) external onlyRole(ADMIN_ROLE) {
        require(addresses.length == amounts.length, "Length mismatch");

        for (uint256 i = 0; i < addresses.length; i++) {
            address beneficiary = addresses[i];
            uint256 amount = amounts[i];

            if (beneficiary == address(0)) revert ZeroAddress();
            if (amount == 0) revert ZeroAmount();
            if (beneficiaries[beneficiary].allocation > 0) revert BeneficiaryExists();

            beneficiaries[beneficiary] = Beneficiary({
                allocation: amount,
                claimed: 0,
                revoked: false,
                revokedTime: 0
            });

            beneficiaryList.push(beneficiary);
            totalAllocated += amount;

            emit BeneficiaryAdded(beneficiary, amount);
        }
    }

    /**
     * @notice Increase allocation for existing beneficiary
     */
    function increaseAllocation(address beneficiary, uint256 amount) external onlyRole(ADMIN_ROLE) {
        if (beneficiary == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();

        Beneficiary storage b = beneficiaries[beneficiary];
        if (b.allocation == 0) revert NoAllocation();
        if (b.revoked) revert AlreadyRevoked();

        b.allocation += amount;
        totalAllocated += amount;

        emit AllocationIncreased(beneficiary, amount, b.allocation);
    }

    /**
     * @notice Revoke allocation for terminated team member
     * @dev Vested tokens remain claimable, unvested tokens returned
     */
    function revokeAllocation(address beneficiary) external onlyRole(ADMIN_ROLE) {
        Beneficiary storage b = beneficiaries[beneficiary];
        if (b.allocation == 0) revert NoAllocation();
        if (b.revoked) revert AlreadyRevoked();

        b.revoked = true;
        b.revokedTime = block.timestamp;

        // Calculate unvested amount
        uint256 vested = _vestedAmount(beneficiary);
        uint256 unvested = b.allocation - vested;

        totalRevoked += unvested;

        emit AllocationRevoked(beneficiary, unvested);
    }

    // ==================== Vesting Control ====================

    /**
     * @notice Start the vesting period
     */
    function startVesting() external onlyRole(ADMIN_ROLE) {
        if (vestingStarted) revert VestingAlreadyStarted();

        vestingStarted = true;
        vestingStartTime = block.timestamp;

        emit VestingStarted(vestingStartTime);
    }

    /**
     * @notice Start vesting at a specific time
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

        // Check cliff has ended
        if (block.timestamp < vestingStartTime + CLIFF_DURATION) {
            revert CliffNotEnded();
        }

        Beneficiary storage b = beneficiaries[msg.sender];
        if (b.allocation == 0) revert NoAllocation();

        uint256 vested = _vestedAmount(msg.sender);
        uint256 claimable = vested - b.claimed;

        if (claimable == 0) revert NothingToClaim();

        b.claimed += claimable;
        rmh.safeTransfer(msg.sender, claimable);

        emit Claimed(msg.sender, claimable);
    }

    // ==================== View Functions ====================

    /**
     * @notice Check if cliff has ended
     */
    function cliffEnded() external view returns (bool) {
        if (!vestingStarted) return false;
        return block.timestamp >= vestingStartTime + CLIFF_DURATION;
    }

    /**
     * @notice Get time until cliff ends
     */
    function timeUntilCliffEnds() external view returns (uint256) {
        if (!vestingStarted) return CLIFF_DURATION;

        uint256 cliffEndTime = vestingStartTime + CLIFF_DURATION;
        if (block.timestamp >= cliffEndTime) return 0;

        return cliffEndTime - block.timestamp;
    }

    /**
     * @notice Get vested amount for a beneficiary
     */
    function vestedAmount(address beneficiary) external view returns (uint256) {
        return _vestedAmount(beneficiary);
    }

    /**
     * @notice Get claimable amount for a beneficiary
     */
    function claimableAmount(address beneficiary) external view returns (uint256) {
        if (!vestingStarted) return 0;
        if (block.timestamp < vestingStartTime + CLIFF_DURATION) return 0;

        uint256 vested = _vestedAmount(beneficiary);
        return vested - beneficiaries[beneficiary].claimed;
    }

    /**
     * @notice Get locked (unvested) amount for a beneficiary
     */
    function lockedAmount(address beneficiary) external view returns (uint256) {
        Beneficiary storage b = beneficiaries[beneficiary];
        if (b.revoked) {
            // If revoked, only vested portion up to revoke time is theirs
            uint256 vestedAtRevoke = _vestedAmountAt(beneficiary, b.revokedTime);
            return 0; // All unvested is returned to protocol
        }

        uint256 vested = _vestedAmount(beneficiary);
        return b.allocation - vested;
    }

    /**
     * @notice Get comprehensive vesting info
     */
    function vestingInfo(address beneficiary) external view returns (
        uint256 total,
        uint256 vested,
        uint256 claimedAmount,
        uint256 claimable,
        uint256 locked,
        bool isRevoked
    ) {
        Beneficiary storage b = beneficiaries[beneficiary];
        total = b.allocation;
        vested = _vestedAmount(beneficiary);
        claimedAmount = b.claimed;

        if (!vestingStarted || block.timestamp < vestingStartTime + CLIFF_DURATION) {
            claimable = 0;
        } else {
            claimable = vested - claimedAmount;
        }

        if (b.revoked) {
            locked = 0;
        } else {
            locked = total - vested;
        }

        isRevoked = b.revoked;
    }

    /**
     * @notice Get number of beneficiaries
     */
    function beneficiaryCount() external view returns (uint256) {
        return beneficiaryList.length;
    }

    /**
     * @notice Get time until fully vested
     */
    function timeUntilFullyVested() external view returns (uint256) {
        if (!vestingStarted) return CLIFF_DURATION + VESTING_DURATION;

        uint256 endTime = vestingStartTime + CLIFF_DURATION + VESTING_DURATION;
        if (block.timestamp >= endTime) return 0;

        return endTime - block.timestamp;
    }

    // ==================== Internal Functions ====================

    function _vestedAmount(address beneficiary) internal view returns (uint256) {
        return _vestedAmountAt(beneficiary, block.timestamp);
    }

    function _vestedAmountAt(address beneficiary, uint256 timestamp) internal view returns (uint256) {
        Beneficiary storage b = beneficiaries[beneficiary];
        if (b.allocation == 0) return 0;
        if (!vestingStarted) return 0;

        // If revoked, cap at revoke time
        uint256 effectiveTime = b.revoked ? b.revokedTime : timestamp;

        // Still in cliff period
        uint256 cliffEndTime = vestingStartTime + CLIFF_DURATION;
        if (effectiveTime < cliffEndTime) {
            return 0;
        }

        // After cliff, calculate linear vesting
        uint256 elapsed = effectiveTime - cliffEndTime;
        if (elapsed >= VESTING_DURATION) {
            return b.allocation;  // Fully vested
        }

        // Linear vesting
        return (b.allocation * elapsed) / VESTING_DURATION;
    }

    // ==================== Admin Functions ====================

    /**
     * @notice Withdraw revoked/unallocated tokens
     * @dev Returns tokens from revoked allocations to treasury
     */
    function withdrawRevoked(address to) external onlyRole(ADMIN_ROLE) {
        require(totalRevoked > 0, "Nothing to withdraw");

        uint256 amount = totalRevoked;
        totalRevoked = 0;

        rmh.safeTransfer(to, amount);
    }

    /**
     * @notice Emergency withdraw unallocated tokens
     */
    function emergencyWithdraw(address to, uint256 amount) external onlyRole(ADMIN_ROLE) {
        uint256 balance = rmh.balanceOf(address(this));
        uint256 committed = totalAllocated - totalRevoked;

        require(amount <= balance - committed, "Cannot withdraw committed tokens");

        rmh.safeTransfer(to, amount);
    }
}
