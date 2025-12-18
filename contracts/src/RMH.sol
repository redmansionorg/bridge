// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Nonces.sol";

/**
 * @title RMH
 * @notice RMC ecosystem governance token
 * @dev Implements ERC-20 with ERC-20 Votes extension for DAO governance
 *
 * Token Distribution (100M total):
 * - 20% A Round investors (via CrowdDeposit + Vesting)
 * - 20% B Round investors (via CrowdDeposit + Vesting)
 * - 20% Developers (via TeamVesting)
 * - 10% Creators (via TeamVesting)
 * - 10% Community (via Treasury/DAO)
 * - 10% Operations (via Treasury)
 * - 10% Reserve (via Treasury)
 *
 * Key features:
 * - 18 decimals (standard ERC-20)
 * - ERC-20 Votes for on-chain governance
 * - ERC-2612 Permit for gasless approvals
 * - Fixed supply minted at deployment
 * - No additional minting after deployment
 */
contract RMH is ERC20, ERC20Burnable, ERC20Permit, ERC20Votes, AccessControl {
    // ==================== Constants ====================
    uint256 public constant TOTAL_SUPPLY = 100_000_000 * 1e18;  // 100 million

    // Distribution percentages (in basis points, 10000 = 100%)
    uint256 public constant A_ROUND_BPS = 2000;      // 20%
    uint256 public constant B_ROUND_BPS = 2000;      // 20%
    uint256 public constant DEVELOPERS_BPS = 2000;   // 20%
    uint256 public constant CREATORS_BPS = 1000;     // 10%
    uint256 public constant COMMUNITY_BPS = 1000;    // 10%
    uint256 public constant OPERATIONS_BPS = 1000;   // 10%
    uint256 public constant RESERVE_BPS = 1000;      // 10%

    // ==================== Roles ====================
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");

    // ==================== Distribution Addresses ====================
    address public immutable aRoundVesting;
    address public immutable bRoundVesting;
    address public immutable teamVesting;       // Developers + Creators
    address public immutable treasury;          // Community + Operations + Reserve

    // ==================== Events ====================
    event TokensDistributed(
        address indexed aRoundVesting,
        address indexed bRoundVesting,
        address indexed teamVesting,
        address treasury
    );

    // ==================== Errors ====================
    error ZeroAddress();
    error InvalidDistribution();

    // ==================== Constructor ====================
    /**
     * @notice Deploy RMH with initial distribution
     * @param admin Admin address
     * @param _aRoundVesting Address for A round investor vesting contract
     * @param _bRoundVesting Address for B round investor vesting contract
     * @param _teamVesting Address for team (developers + creators) vesting contract
     * @param _treasury Address for treasury (community + operations + reserve)
     */
    constructor(
        address admin,
        address _aRoundVesting,
        address _bRoundVesting,
        address _teamVesting,
        address _treasury
    )
        ERC20("RMC Holder", "RMH")
        ERC20Permit("RMH")
    {
        if (admin == address(0)) revert ZeroAddress();
        if (_aRoundVesting == address(0)) revert ZeroAddress();
        if (_bRoundVesting == address(0)) revert ZeroAddress();
        if (_teamVesting == address(0)) revert ZeroAddress();
        if (_treasury == address(0)) revert ZeroAddress();

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);

        aRoundVesting = _aRoundVesting;
        bRoundVesting = _bRoundVesting;
        teamVesting = _teamVesting;
        treasury = _treasury;

        // Calculate distribution amounts
        uint256 aRoundAmount = (TOTAL_SUPPLY * A_ROUND_BPS) / 10000;       // 20M
        uint256 bRoundAmount = (TOTAL_SUPPLY * B_ROUND_BPS) / 10000;       // 20M
        uint256 teamAmount = (TOTAL_SUPPLY * (DEVELOPERS_BPS + CREATORS_BPS)) / 10000;  // 30M
        uint256 treasuryAmount = (TOTAL_SUPPLY * (COMMUNITY_BPS + OPERATIONS_BPS + RESERVE_BPS)) / 10000;  // 30M

        // Verify total
        if (aRoundAmount + bRoundAmount + teamAmount + treasuryAmount != TOTAL_SUPPLY) {
            revert InvalidDistribution();
        }

        // Mint to distribution addresses
        _mint(_aRoundVesting, aRoundAmount);
        _mint(_bRoundVesting, bRoundAmount);
        _mint(_teamVesting, teamAmount);
        _mint(_treasury, treasuryAmount);

        emit TokensDistributed(_aRoundVesting, _bRoundVesting, _teamVesting, _treasury);
    }

    // ==================== View Functions ====================

    /**
     * @notice Get the amount allocated for each distribution category
     */
    function getDistributionAmounts() external pure returns (
        uint256 aRound,
        uint256 bRound,
        uint256 team,
        uint256 treasuryAmount
    ) {
        aRound = (TOTAL_SUPPLY * A_ROUND_BPS) / 10000;
        bRound = (TOTAL_SUPPLY * B_ROUND_BPS) / 10000;
        team = (TOTAL_SUPPLY * (DEVELOPERS_BPS + CREATORS_BPS)) / 10000;
        treasuryAmount = (TOTAL_SUPPLY * (COMMUNITY_BPS + OPERATIONS_BPS + RESERVE_BPS)) / 10000;
    }

    // ==================== Required Overrides ====================

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Votes) {
        super._update(from, to, value);
    }

    function nonces(address owner) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner);
    }
}
