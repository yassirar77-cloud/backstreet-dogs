const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

describe("LiquidityLock", function () {
  async function deployLockFixture() {
    const [owner, user1, user2] = await ethers.getSigners();

    // Deploy a mock ERC20 token (LP token)
    const MockToken = await ethers.getContractFactory("BackStreetDogs");
    const UNISWAP_ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D";
    const lpToken = await MockToken.deploy(owner.address, owner.address, UNISWAP_ROUTER);

    // Deploy liquidity lock contract
    const LiquidityLock = await ethers.getContractFactory("LiquidityLock");
    const lock = await LiquidityLock.deploy();

    // Transfer some LP tokens to users
    const amount = ethers.parseUnits("1000000", 18);
    await lpToken.transfer(user1.address, amount);
    await lpToken.transfer(user2.address, amount);

    return { lock, lpToken, owner, user1, user2, amount };
  }

  describe("Deployment", function () {
    it("Should set the correct owner", async function () {
      const { lock, owner } = await loadFixture(deployLockFixture);
      expect(await lock.owner()).to.equal(owner.address);
    });
  });

  describe("Locking Tokens", function () {
    it("Should lock tokens successfully", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60; // 1 year

      // Approve lock contract
      await lpToken.connect(user1).approve(await lock.getAddress(), amount);

      // Lock tokens
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      expect(await lpToken.balanceOf(await lock.getAddress())).to.equal(amount);
    });

    it("Should emit TokensLocked event", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);

      await expect(lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate))
        .to.emit(lock, "TokensLocked");
    });

    it("Should return correct lock ID", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);

      const tx = await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);
      const receipt = await tx.wait();

      // Lock ID should be 1 (first lock)
      const lockInfo = await lock.getLock(1);
      expect(lockInfo.id).to.equal(1);
    });

    it("Should fail if token address is zero", async function () {
      const { lock, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await expect(
        lock.connect(user1).lockTokens(ethers.ZeroAddress, amount, unlockDate)
      ).to.be.revertedWith("Invalid token address");
    });

    it("Should fail if amount is zero", async function () {
      const { lock, lpToken, user1 } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await expect(
        lock.connect(user1).lockTokens(await lpToken.getAddress(), 0, unlockDate)
      ).to.be.revertedWith("Amount must be greater than 0");
    });

    it("Should fail if unlock date is in the past", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) - 1;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);

      await expect(
        lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate)
      ).to.be.revertedWith("Unlock date must be in the future");
    });

    it("Should create multiple locks for same user", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);

      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount / 2n, unlockDate);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount / 2n, unlockDate);

      expect(await lock.getUserLockCount(user1.address)).to.equal(2);
    });
  });

  describe("Withdrawing Tokens", function () {
    it("Should withdraw tokens after unlock date", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      // Fast forward past unlock date
      await time.increaseTo(unlockDate + 1);

      await lock.connect(user1).withdrawTokens(1);

      expect(await lpToken.balanceOf(user1.address)).to.equal(amount);
    });

    it("Should emit TokensWithdrawn event", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await time.increaseTo(unlockDate + 1);

      await expect(lock.connect(user1).withdrawTokens(1))
        .to.emit(lock, "TokensWithdrawn");
    });

    it("Should fail if tokens are still locked", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await expect(
        lock.connect(user1).withdrawTokens(1)
      ).to.be.revertedWith("Tokens are still locked");
    });

    it("Should fail if not lock owner", async function () {
      const { lock, lpToken, user1, user2, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await time.increaseTo(unlockDate + 1);

      await expect(
        lock.connect(user2).withdrawTokens(1)
      ).to.be.revertedWith("Not the lock owner");
    });

    it("Should fail if tokens already withdrawn", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await time.increaseTo(unlockDate + 1);
      await lock.connect(user1).withdrawTokens(1);

      await expect(
        lock.connect(user1).withdrawTokens(1)
      ).to.be.revertedWith("Tokens already withdrawn");
    });
  });

  describe("Extending Locks", function () {
    it("Should extend lock duration", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;
      const newUnlockDate = unlockDate + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await lock.connect(user1).extendLock(1, newUnlockDate);

      const lockInfo = await lock.getLock(1);
      expect(lockInfo.unlockDate).to.equal(newUnlockDate);
    });

    it("Should emit LockExtended event", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;
      const newUnlockDate = unlockDate + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await expect(lock.connect(user1).extendLock(1, newUnlockDate))
        .to.emit(lock, "LockExtended")
        .withArgs(1, unlockDate, newUnlockDate);
    });

    it("Should fail if new unlock date is not later", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await expect(
        lock.connect(user1).extendLock(1, unlockDate - 1)
      ).to.be.revertedWith("New unlock date must be later");
    });

    it("Should fail if not lock owner", async function () {
      const { lock, lpToken, user1, user2, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;
      const newUnlockDate = unlockDate + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await expect(
        lock.connect(user2).extendLock(1, newUnlockDate)
      ).to.be.revertedWith("Not the lock owner");
    });
  });

  describe("Transferring Lock Ownership", function () {
    it("Should transfer lock ownership", async function () {
      const { lock, lpToken, user1, user2, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await lock.connect(user1).transferLockOwnership(1, user2.address);

      const lockInfo = await lock.getLock(1);
      expect(lockInfo.owner).to.equal(user2.address);
    });

    it("Should emit LockTransferred event", async function () {
      const { lock, lpToken, user1, user2, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await expect(lock.connect(user1).transferLockOwnership(1, user2.address))
        .to.emit(lock, "LockTransferred")
        .withArgs(1, user1.address, user2.address);
    });

    it("Should fail if new owner is zero address", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      await expect(
        lock.connect(user1).transferLockOwnership(1, ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid new owner address");
    });
  });

  describe("Queries", function () {
    it("Should return correct lock information", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      const lockInfo = await lock.getLock(1);
      expect(lockInfo.token).to.equal(await lpToken.getAddress());
      expect(lockInfo.owner).to.equal(user1.address);
      expect(lockInfo.amount).to.equal(amount);
      expect(lockInfo.unlockDate).to.equal(unlockDate);
    });

    it("Should return user lock count", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount / 2n, unlockDate);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount / 2n, unlockDate);

      expect(await lock.getUserLockCount(user1.address)).to.equal(2);
    });

    it("Should return if lock is unlocked", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      expect(await lock.isUnlocked(1)).to.equal(false);

      await time.increaseTo(unlockDate + 1);

      expect(await lock.isUnlocked(1)).to.equal(true);
    });

    it("Should return time until unlock", async function () {
      const { lock, lpToken, user1, amount } = await loadFixture(deployLockFixture);

      const currentTime = await time.latest();
      const unlockDate = currentTime + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount, unlockDate);

      const timeUntilUnlock = await lock.getTimeUntilUnlock(1);
      expect(timeUntilUnlock).to.be.closeTo(365 * 24 * 60 * 60, 10);
    });

    it("Should return total locked by token", async function () {
      const { lock, lpToken, user1, user2, amount } = await loadFixture(deployLockFixture);

      const unlockDate = (await time.latest()) + 365 * 24 * 60 * 60;

      await lpToken.connect(user1).approve(await lock.getAddress(), amount);
      await lpToken.connect(user2).approve(await lock.getAddress(), amount);

      await lock.connect(user1).lockTokens(await lpToken.getAddress(), amount / 2n, unlockDate);
      await lock.connect(user2).lockTokens(await lpToken.getAddress(), amount / 2n, unlockDate);

      expect(await lock.getTotalLockedByToken(await lpToken.getAddress())).to.equal(amount);
    });
  });
});
