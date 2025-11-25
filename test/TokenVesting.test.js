const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

describe("TokenVesting", function () {
  async function deployVestingFixture() {
    const [owner, beneficiary, other] = await ethers.getSigners();

    // Deploy a mock ERC20 token
    const MockToken = await ethers.getContractFactory("BackStreetDogs");
    const UNISWAP_ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D";
    const token = await MockToken.deploy(owner.address, owner.address, UNISWAP_ROUTER);

    // Deploy vesting contract
    const TokenVesting = await ethers.getContractFactory("TokenVesting");
    const vesting = await TokenVesting.deploy(await token.getAddress());

    // Transfer tokens to vesting contract
    const vestingAmount = ethers.parseUnits("1000000", 18);
    await token.transfer(await vesting.getAddress(), vestingAmount);

    return { vesting, token, owner, beneficiary, other, vestingAmount };
  }

  describe("Deployment", function () {
    it("Should set the correct token address", async function () {
      const { vesting, token } = await loadFixture(deployVestingFixture);
      expect(await vesting.getToken()).to.equal(await token.getAddress());
    });

    it("Should set the correct owner", async function () {
      const { vesting, owner } = await loadFixture(deployVestingFixture);
      expect(await vesting.owner()).to.equal(owner.address);
    });
  });

  describe("Creating Vesting Schedules", function () {
    it("Should create a vesting schedule", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const cliff = 0;
      const duration = 365 * 24 * 60 * 60; // 1 year
      const slicePeriod = 1;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        cliff,
        duration,
        slicePeriod,
        false,
        vestingAmount
      );

      expect(await vesting.getVestingSchedulesCount()).to.equal(1);
    });

    it("Should emit VestingScheduleCreated event", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const cliff = 0;
      const duration = 365 * 24 * 60 * 60;
      const slicePeriod = 1;

      const tx = vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        cliff,
        duration,
        slicePeriod,
        false,
        vestingAmount
      );

      await expect(tx).to.emit(vesting, "VestingScheduleCreated");
    });

    it("Should fail if beneficiary is zero address", async function () {
      const { vesting, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();

      await expect(
        vesting.createVestingSchedule(
          ethers.ZeroAddress,
          startTime,
          0,
          365 * 24 * 60 * 60,
          1,
          false,
          vestingAmount
        )
      ).to.be.revertedWith("Beneficiary cannot be zero address");
    });

    it("Should fail if duration is zero", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();

      await expect(
        vesting.createVestingSchedule(
          beneficiary.address,
          startTime,
          0,
          0,
          1,
          false,
          vestingAmount
        )
      ).to.be.revertedWith("Duration must be > 0");
    });

    it("Should fail if amount is zero", async function () {
      const { vesting, beneficiary } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();

      await expect(
        vesting.createVestingSchedule(
          beneficiary.address,
          startTime,
          0,
          365 * 24 * 60 * 60,
          1,
          false,
          0
        )
      ).to.be.revertedWith("Amount must be > 0");
    });

    it("Should fail if insufficient tokens available", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const excessiveAmount = vestingAmount + ethers.parseUnits("1", 18);

      await expect(
        vesting.createVestingSchedule(
          beneficiary.address,
          startTime,
          0,
          365 * 24 * 60 * 60,
          1,
          false,
          excessiveAmount
        )
      ).to.be.revertedWith("Insufficient tokens available");
    });
  });

  describe("Vesting Release", function () {
    it("Should not release tokens before cliff", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const cliff = 30 * 24 * 60 * 60; // 30 days
      const duration = 365 * 24 * 60 * 60;
      const slicePeriod = 1;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        cliff,
        duration,
        slicePeriod,
        false,
        vestingAmount
      );

      const scheduleId = await vesting.computeNextVestingScheduleIdForHolder(beneficiary.address);
      const releasable = await vesting.computeReleasableAmount(scheduleId);

      expect(releasable).to.equal(0);
    });

    it("Should release proportional tokens after time passes", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const cliff = 0;
      const duration = 365 * 24 * 60 * 60; // 1 year
      const slicePeriod = 24 * 60 * 60; // 1 day

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        cliff,
        duration,
        slicePeriod,
        false,
        vestingAmount
      );

      // Fast forward 6 months (50% of vesting period)
      await time.increase(182 * 24 * 60 * 60);

      const scheduleId = await vesting.getVestingIdAtIndex(0);
      const releasable = await vesting.computeReleasableAmount(scheduleId);

      // Should be approximately 50% of vested amount (with some rounding)
      const expectedReleasable = vestingAmount / 2n;
      expect(releasable).to.be.closeTo(expectedReleasable, ethers.parseUnits("10000", 18));
    });

    it("Should allow beneficiary to release vested tokens", async function () {
      const { vesting, token, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const cliff = 0;
      const duration = 365 * 24 * 60 * 60;
      const slicePeriod = 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        cliff,
        duration,
        slicePeriod,
        false,
        vestingAmount
      );

      // Fast forward 6 months
      await time.increase(182 * 24 * 60 * 60);

      const scheduleId = await vesting.getVestingIdAtIndex(0);
      const releasable = await vesting.computeReleasableAmount(scheduleId);

      await vesting.connect(beneficiary).release(scheduleId, releasable);

      expect(await token.balanceOf(beneficiary.address)).to.equal(releasable);
    });

    it("Should emit Released event when tokens are released", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const duration = 365 * 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        duration,
        1,
        false,
        vestingAmount
      );

      await time.increase(182 * 24 * 60 * 60);

      const scheduleId = await vesting.getVestingIdAtIndex(0);
      const releasable = await vesting.computeReleasableAmount(scheduleId);

      await expect(vesting.connect(beneficiary).release(scheduleId, releasable))
        .to.emit(vesting, "Released")
        .withArgs(scheduleId, releasable);
    });

    it("Should not allow releasing more than vested amount", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const duration = 365 * 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        duration,
        1,
        false,
        vestingAmount
      );

      await time.increase(182 * 24 * 60 * 60);

      const scheduleId = await vesting.getVestingIdAtIndex(0);

      await expect(
        vesting.connect(beneficiary).release(scheduleId, vestingAmount)
      ).to.be.revertedWith("Cannot release more than vested amount");
    });

    it("Should release all tokens after vesting period ends", async function () {
      const { vesting, token, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const duration = 365 * 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        duration,
        1,
        false,
        vestingAmount
      );

      // Fast forward past vesting period
      await time.increase(duration + 1);

      const scheduleId = await vesting.getVestingIdAtIndex(0);
      const releasable = await vesting.computeReleasableAmount(scheduleId);

      expect(releasable).to.equal(vestingAmount);

      await vesting.connect(beneficiary).release(scheduleId, releasable);
      expect(await token.balanceOf(beneficiary.address)).to.equal(vestingAmount);
    });
  });

  describe("Revocation", function () {
    it("Should allow owner to revoke revocable schedule", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const duration = 365 * 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        duration,
        1,
        true, // revocable
        vestingAmount
      );

      const scheduleId = await vesting.getVestingIdAtIndex(0);
      await vesting.revoke(scheduleId);

      const schedule = await vesting.getVestingSchedule(scheduleId);
      expect(schedule.revoked).to.equal(true);
    });

    it("Should not allow revoking non-revocable schedule", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const duration = 365 * 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        duration,
        1,
        false, // not revocable
        vestingAmount
      );

      const scheduleId = await vesting.getVestingIdAtIndex(0);

      await expect(
        vesting.revoke(scheduleId)
      ).to.be.revertedWith("Vesting is not revocable");
    });

    it("Should release vested tokens before revoking", async function () {
      const { vesting, token, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();
      const duration = 365 * 24 * 60 * 60;

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        duration,
        1,
        true,
        vestingAmount
      );

      // Fast forward
      await time.increase(182 * 24 * 60 * 60);

      const scheduleId = await vesting.getVestingIdAtIndex(0);
      await vesting.revoke(scheduleId);

      // Beneficiary should have received vested tokens
      expect(await token.balanceOf(beneficiary.address)).to.be.gt(0);
    });
  });

  describe("Queries", function () {
    it("Should return correct vesting schedule count", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      expect(await vesting.getVestingSchedulesCount()).to.equal(0);

      const startTime = await time.latest();
      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        365 * 24 * 60 * 60,
        1,
        false,
        vestingAmount / 2n
      );

      expect(await vesting.getVestingSchedulesCount()).to.equal(1);
    });

    it("Should return correct vesting schedules for beneficiary", async function () {
      const { vesting, beneficiary, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        365 * 24 * 60 * 60,
        1,
        false,
        vestingAmount / 2n
      );

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        365 * 24 * 60 * 60,
        1,
        false,
        vestingAmount / 2n
      );

      expect(await vesting.getVestingSchedulesCountByBeneficiary(beneficiary.address)).to.equal(2);
    });

    it("Should return withdrawable amount", async function () {
      const { vesting, vestingAmount } = await loadFixture(deployVestingFixture);

      expect(await vesting.getWithdrawableAmount()).to.equal(vestingAmount);
    });
  });

  describe("Access Control", function () {
    it("Should only allow owner to create vesting schedules", async function () {
      const { vesting, beneficiary, other, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();

      await expect(
        vesting.connect(other).createVestingSchedule(
          beneficiary.address,
          startTime,
          0,
          365 * 24 * 60 * 60,
          1,
          false,
          vestingAmount
        )
      ).to.be.reverted;
    });

    it("Should only allow owner to revoke schedules", async function () {
      const { vesting, beneficiary, other, vestingAmount } = await loadFixture(deployVestingFixture);

      const startTime = await time.latest();

      await vesting.createVestingSchedule(
        beneficiary.address,
        startTime,
        0,
        365 * 24 * 60 * 60,
        1,
        true,
        vestingAmount
      );

      const scheduleId = await vesting.getVestingIdAtIndex(0);

      await expect(
        vesting.connect(other).revoke(scheduleId)
      ).to.be.reverted;
    });
  });
});
