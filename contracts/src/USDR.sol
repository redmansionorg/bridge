// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

/**
 * @title USDR
 * @notice RMC ecosystem stablecoin, 1:1 pegged with USDC
 * @dev Implements ERC-20, ERC-2612 (Permit), ERC-3009 (Transfer With Authorization)
 *
 * Key features:
 * - 6 decimals (same as USDC)
 * - Multi-sig mint with M/N configuration
 * - Daily and single mint limits
 * - ERC-3009 for x402 payment protocol support
 * - Pausable for emergency
 */
contract USDR is ERC20, ERC20Burnable, ERC20Pausable, ERC20Permit, AccessControl {
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    // ==================== Roles ====================
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // ==================== Multi-sig Configuration ====================
    uint256 public requiredSignatures;
    uint256 public totalRelayers;

    // ==================== Mint Limits ====================
    uint256 public dailyMintLimit;    // Daily limit, 0 = unlimited
    uint256 public singleMintLimit;   // Single tx limit, 0 = unlimited
    uint256 public dailyMinted;       // Amount minted today
    uint256 public lastMintDay;       // Last mint day (timestamp / 1 days)

    // ==================== Anti-replay for Multi-sig Mint ====================
    mapping(bytes32 => bool) public processedMints;

    // ==================== ERC-3009 State ====================
    // Random nonce state for ERC-3009 (not sequential like ERC-2612)
    mapping(address => mapping(bytes32 => bool)) private _authorizationStates;

    // ==================== ERC-3009 Type Hashes ====================
    bytes32 public constant TRANSFER_WITH_AUTHORIZATION_TYPEHASH = keccak256(
        "TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    bytes32 public constant RECEIVE_WITH_AUTHORIZATION_TYPEHASH = keccak256(
        "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
    );

    bytes32 public constant CANCEL_AUTHORIZATION_TYPEHASH = keccak256(
        "CancelAuthorization(address authorizer,bytes32 nonce)"
    );

    // ==================== Events ====================
    event MintExecuted(
        address indexed to,
        uint256 amount,
        bytes32 indexed sourceChain,
        bytes32 indexed sourceTxHash,
        uint256 signaturesCount
    );
    event RelayerConfigUpdated(uint256 required, uint256 total);
    event MintLimitsUpdated(uint256 dailyLimit, uint256 singleLimit);
    event AuthorizationUsed(address indexed authorizer, bytes32 indexed nonce);
    event AuthorizationCanceled(address indexed authorizer, bytes32 indexed nonce);

    // ==================== Errors ====================
    error ExceedsSingleLimit(uint256 amount, uint256 limit);
    error ExceedsDailyLimit(uint256 requested, uint256 available);
    error InsufficientSignatures(uint256 provided, uint256 required);
    error InvalidSigner(address signer);
    error DuplicateSignature(address signer);
    error AlreadyProcessed(bytes32 mintId);
    error AuthorizationExpired(uint256 validBefore, uint256 currentTime);
    error AuthorizationNotYetValid(uint256 validAfter, uint256 currentTime);
    error AuthorizationAlreadyUsed(address authorizer, bytes32 nonce);
    error CallerMustBePayee(address caller, address payee);
    error InvalidSignature();

    // ==================== Constructor ====================
    constructor(address admin)
        ERC20("USD RMC", "USDR")
        ERC20Permit("USDR")
    {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADMIN_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);

        // Default: 1/1 for MVP
        requiredSignatures = 1;
        totalRelayers = 1;

        // Default: no limits (0 = unlimited)
        dailyMintLimit = 0;
        singleMintLimit = 0;
    }

    // ==================== ERC-20 Overrides ====================

    /**
     * @notice Returns 6 decimals (same as USDC)
     */
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    // ==================== Multi-sig Mint ====================

    /**
     * @notice Mint with multi-sig verification
     * @param to Recipient address
     * @param amount Amount to mint
     * @param sourceChain Source chain identifier (e.g., keccak256("arbitrum"))
     * @param sourceTxHash Transaction hash on source chain
     * @param sourceNonce Nonce from source chain deposit
     * @param signatures Array of relayer signatures
     */
    function mintWithSignatures(
        address to,
        uint256 amount,
        bytes32 sourceChain,
        bytes32 sourceTxHash,
        uint256 sourceNonce,
        bytes[] calldata signatures
    ) external whenNotPaused {
        // 1. Check signature count
        if (signatures.length < requiredSignatures) {
            revert InsufficientSignatures(signatures.length, requiredSignatures);
        }

        // 2. Build mint ID for anti-replay
        bytes32 mintId = keccak256(abi.encodePacked(sourceChain, sourceTxHash, sourceNonce));
        if (processedMints[mintId]) {
            revert AlreadyProcessed(mintId);
        }

        // 3. Check mint limits
        _checkMintLimits(amount);

        // 4. Build message hash
        bytes32 messageHash = keccak256(abi.encodePacked(
            block.chainid,
            address(this),
            to,
            amount,
            sourceChain,
            sourceTxHash,
            sourceNonce
        ));
        bytes32 ethSignedHash = messageHash.toEthSignedMessageHash();

        // 5. Verify signatures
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

        // 6. Mark as processed
        processedMints[mintId] = true;

        // 7. Update daily minted
        _updateDailyMinted(amount);

        // 8. Execute mint
        _mint(to, amount);

        emit MintExecuted(to, amount, sourceChain, sourceTxHash, signatures.length);
    }

    /**
     * @notice Simple mint for 1/1 configuration (backward compatible)
     * @dev Only works when requiredSignatures == 1
     */
    function mint(address to, uint256 amount) external onlyRole(RELAYER_ROLE) whenNotPaused {
        require(requiredSignatures == 1, "Use mintWithSignatures for multi-sig");

        _checkMintLimits(amount);
        _updateDailyMinted(amount);
        _mint(to, amount);
    }

    // ==================== Mint Limit Helpers ====================

    function _checkMintLimits(uint256 amount) internal view {
        // Single limit check (0 = unlimited)
        if (singleMintLimit > 0 && amount > singleMintLimit) {
            revert ExceedsSingleLimit(amount, singleMintLimit);
        }

        // Daily limit check (0 = unlimited)
        if (dailyMintLimit > 0) {
            uint256 today = block.timestamp / 1 days;
            uint256 todayMinted = (today > lastMintDay) ? 0 : dailyMinted;

            if (todayMinted + amount > dailyMintLimit) {
                revert ExceedsDailyLimit(amount, dailyMintLimit - todayMinted);
            }
        }
    }

    function _updateDailyMinted(uint256 amount) internal {
        if (dailyMintLimit > 0) {
            uint256 today = block.timestamp / 1 days;
            if (today > lastMintDay) {
                dailyMinted = amount;
                lastMintDay = today;
            } else {
                dailyMinted += amount;
            }
        }
    }

    /**
     * @notice Get remaining daily mint capacity
     */
    function remainingDailyMint() external view returns (uint256) {
        if (dailyMintLimit == 0) {
            return type(uint256).max; // Unlimited
        }

        uint256 today = block.timestamp / 1 days;
        uint256 todayMinted = (today > lastMintDay) ? 0 : dailyMinted;

        if (todayMinted >= dailyMintLimit) {
            return 0;
        }
        return dailyMintLimit - todayMinted;
    }

    // ==================== ERC-3009: Transfer With Authorization ====================

    /**
     * @notice Execute a transfer with a signed authorization (anyone can submit)
     * @dev For general meta-transaction use cases
     */
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external whenNotPaused {
        _requireValidAuthorization(from, validAfter, validBefore, nonce);

        bytes32 structHash = keccak256(abi.encode(
            TRANSFER_WITH_AUTHORIZATION_TYPEHASH,
            from,
            to,
            value,
            validAfter,
            validBefore,
            nonce
        ));

        _validateSignature(from, structHash, v, r, s);
        _markAuthorizationUsed(from, nonce);

        _transfer(from, to, value);
    }

    /**
     * @notice Execute a transfer with a signed authorization (only payee can submit)
     * @dev For x402 payment protocol - prevents front-running attacks
     * @param from Payer address
     * @param to Payee address (must be msg.sender)
     */
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external whenNotPaused {
        // Critical: only the payee can call this
        if (msg.sender != to) {
            revert CallerMustBePayee(msg.sender, to);
        }

        _requireValidAuthorization(from, validAfter, validBefore, nonce);

        bytes32 structHash = keccak256(abi.encode(
            RECEIVE_WITH_AUTHORIZATION_TYPEHASH,
            from,
            to,
            value,
            validAfter,
            validBefore,
            nonce
        ));

        _validateSignature(from, structHash, v, r, s);
        _markAuthorizationUsed(from, nonce);

        _transfer(from, to, value);
    }

    /**
     * @notice Cancel an authorization
     * @dev The authorizer can cancel their own unused authorization
     */
    function cancelAuthorization(
        address authorizer,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        if (_authorizationStates[authorizer][nonce]) {
            revert AuthorizationAlreadyUsed(authorizer, nonce);
        }

        bytes32 structHash = keccak256(abi.encode(
            CANCEL_AUTHORIZATION_TYPEHASH,
            authorizer,
            nonce
        ));

        _validateSignature(authorizer, structHash, v, r, s);
        _authorizationStates[authorizer][nonce] = true;

        emit AuthorizationCanceled(authorizer, nonce);
    }

    /**
     * @notice Check if an authorization nonce has been used
     */
    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool) {
        return _authorizationStates[authorizer][nonce];
    }

    // ==================== ERC-3009 Internal Helpers ====================

    function _requireValidAuthorization(
        address authorizer,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce
    ) internal view {
        if (block.timestamp <= validAfter) {
            revert AuthorizationNotYetValid(validAfter, block.timestamp);
        }
        if (block.timestamp >= validBefore) {
            revert AuthorizationExpired(validBefore, block.timestamp);
        }
        if (_authorizationStates[authorizer][nonce]) {
            revert AuthorizationAlreadyUsed(authorizer, nonce);
        }
    }

    function _validateSignature(
        address signer,
        bytes32 structHash,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) internal view {
        bytes32 digest = _hashTypedDataV4(structHash);
        address recoveredSigner = ECDSA.recover(digest, v, r, s);

        if (recoveredSigner != signer) {
            revert InvalidSignature();
        }
    }

    function _markAuthorizationUsed(address authorizer, bytes32 nonce) internal {
        _authorizationStates[authorizer][nonce] = true;
        emit AuthorizationUsed(authorizer, nonce);
    }

    // ==================== Admin Functions ====================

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
     * @notice Update mint limits
     * @param _dailyLimit Daily mint limit (0 = unlimited)
     * @param _singleLimit Single transaction limit (0 = unlimited)
     */
    function setMintLimits(uint256 _dailyLimit, uint256 _singleLimit) external onlyRole(ADMIN_ROLE) {
        dailyMintLimit = _dailyLimit;
        singleMintLimit = _singleLimit;

        emit MintLimitsUpdated(_dailyLimit, _singleLimit);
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

    // ==================== Required Overrides ====================

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Pausable) {
        super._update(from, to, value);
    }
}
