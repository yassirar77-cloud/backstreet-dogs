// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title LiquidityLock
 * @dev Contract to lock LP tokens for a specified period
 * Supports multiple locks with different unlock times
 */
contract LiquidityLock is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Lock {
        uint256 id;
        address token;
        address owner;
        uint256 amount;
        uint256 lockDate;
        uint256 unlockDate;
        bool withdrawn;
    }

    uint256 private lockIdCounter;
    mapping(uint256 => Lock) public locks;
    mapping(address => uint256[]) private userLocks;
    mapping(address => uint256) public totalLockedByToken;

    event TokensLocked(
        uint256 indexed lockId,
        address indexed token,
        address indexed owner,
        uint256 amount,
        uint256 unlockDate
    );
    event TokensWithdrawn(
        uint256 indexed lockId,
        address indexed token,
        address indexed owner,
        uint256 amount
    );
    event LockExtended(
        uint256 indexed lockId,
        uint256 oldUnlockDate,
        uint256 newUnlockDate
    );
    event LockTransferred(
        uint256 indexed lockId,
        address indexed oldOwner,
        address indexed newOwner
    );

    constructor() Ownable(msg.sender) {}

    /**
     * @notice Lock LP tokens for a specified period
     * @param token The address of the LP token to lock
     * @param amount The amount of tokens to lock
     * @param unlockDate The timestamp when tokens can be withdrawn
     */
    function lockTokens(
        address token,
        uint256 amount,
        uint256 unlockDate
    ) external nonReentrant returns (uint256) {
        require(token != address(0), "Invalid token address");
        require(amount > 0, "Amount must be greater than 0");
        require(unlockDate > block.timestamp, "Unlock date must be in the future");

        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);

        lockIdCounter++;
        uint256 lockId = lockIdCounter;

        locks[lockId] = Lock({
            id: lockId,
            token: token,
            owner: msg.sender,
            amount: amount,
            lockDate: block.timestamp,
            unlockDate: unlockDate,
            withdrawn: false
        });

        userLocks[msg.sender].push(lockId);
        totalLockedByToken[token] += amount;

        emit TokensLocked(lockId, token, msg.sender, amount, unlockDate);

        return lockId;
    }

    /**
     * @notice Withdraw locked tokens after unlock date
     * @param lockId The ID of the lock to withdraw from
     */
    function withdrawTokens(uint256 lockId) external nonReentrant {
        Lock storage lock = locks[lockId];
        require(lock.owner == msg.sender, "Not the lock owner");
        require(!lock.withdrawn, "Tokens already withdrawn");
        require(block.timestamp >= lock.unlockDate, "Tokens are still locked");

        lock.withdrawn = true;
        totalLockedByToken[lock.token] -= lock.amount;

        IERC20(lock.token).safeTransfer(msg.sender, lock.amount);

        emit TokensWithdrawn(lockId, lock.token, msg.sender, lock.amount);
    }

    /**
     * @notice Extend the unlock date of a lock
     * @param lockId The ID of the lock to extend
     * @param newUnlockDate The new unlock date (must be later than current)
     */
    function extendLock(uint256 lockId, uint256 newUnlockDate) external {
        Lock storage lock = locks[lockId];
        require(lock.owner == msg.sender, "Not the lock owner");
        require(!lock.withdrawn, "Tokens already withdrawn");
        require(newUnlockDate > lock.unlockDate, "New unlock date must be later");

        uint256 oldUnlockDate = lock.unlockDate;
        lock.unlockDate = newUnlockDate;

        emit LockExtended(lockId, oldUnlockDate, newUnlockDate);
    }

    /**
     * @notice Transfer lock ownership to another address
     * @param lockId The ID of the lock to transfer
     * @param newOwner The address of the new owner
     */
    function transferLockOwnership(uint256 lockId, address newOwner) external {
        require(newOwner != address(0), "Invalid new owner address");
        Lock storage lock = locks[lockId];
        require(lock.owner == msg.sender, "Not the lock owner");
        require(!lock.withdrawn, "Tokens already withdrawn");

        address oldOwner = lock.owner;
        lock.owner = newOwner;

        // Update user locks mappings
        userLocks[newOwner].push(lockId);
        _removeLockFromUser(oldOwner, lockId);

        emit LockTransferred(lockId, oldOwner, newOwner);
    }

    /**
     * @notice Get lock information by ID
     * @param lockId The ID of the lock
     * @return The lock information
     */
    function getLock(uint256 lockId) external view returns (Lock memory) {
        return locks[lockId];
    }

    /**
     * @notice Get all lock IDs for a user
     * @param user The address of the user
     * @return Array of lock IDs
     */
    function getUserLocks(address user) external view returns (uint256[] memory) {
        return userLocks[user];
    }

    /**
     * @notice Get the number of locks for a user
     * @param user The address of the user
     * @return The number of locks
     */
    function getUserLockCount(address user) external view returns (uint256) {
        return userLocks[user].length;
    }

    /**
     * @notice Get detailed information for all locks of a user
     * @param user The address of the user
     * @return Array of Lock structs
     */
    function getUserLocksDetailed(address user) external view returns (Lock[] memory) {
        uint256[] memory lockIds = userLocks[user];
        Lock[] memory userLocksArray = new Lock[](lockIds.length);

        for (uint256 i = 0; i < lockIds.length; i++) {
            userLocksArray[i] = locks[lockIds[i]];
        }

        return userLocksArray;
    }

    /**
     * @notice Check if tokens are unlocked
     * @param lockId The ID of the lock
     * @return True if tokens are unlocked
     */
    function isUnlocked(uint256 lockId) external view returns (bool) {
        Lock memory lock = locks[lockId];
        return block.timestamp >= lock.unlockDate && !lock.withdrawn;
    }

    /**
     * @notice Get time remaining until unlock
     * @param lockId The ID of the lock
     * @return Time remaining in seconds (0 if already unlocked)
     */
    function getTimeUntilUnlock(uint256 lockId) external view returns (uint256) {
        Lock memory lock = locks[lockId];
        if (block.timestamp >= lock.unlockDate) {
            return 0;
        }
        return lock.unlockDate - block.timestamp;
    }

    /**
     * @notice Get total amount locked for a specific token
     * @param token The address of the token
     * @return The total amount locked
     */
    function getTotalLockedByToken(address token) external view returns (uint256) {
        return totalLockedByToken[token];
    }

    /**
     * @dev Remove a lock ID from a user's lock array
     * @param user The address of the user
     * @param lockId The ID of the lock to remove
     */
    function _removeLockFromUser(address user, uint256 lockId) private {
        uint256[] storage locks = userLocks[user];
        for (uint256 i = 0; i < locks.length; i++) {
            if (locks[i] == lockId) {
                locks[i] = locks[locks.length - 1];
                locks.pop();
                break;
            }
        }
    }

    /**
     * @notice Emergency function to rescue tokens sent by mistake
     * @param token The address of the token to rescue
     * @param amount The amount to rescue
     * @dev Only rescues tokens not locked in any active lock
     */
    function emergencyRescue(address token, uint256 amount) external onlyOwner {
        uint256 balance = IERC20(token).balanceOf(address(this));
        uint256 locked = totalLockedByToken[token];
        uint256 available = balance - locked;

        require(amount <= available, "Cannot rescue locked tokens");
        IERC20(token).safeTransfer(owner(), amount);
    }
}
