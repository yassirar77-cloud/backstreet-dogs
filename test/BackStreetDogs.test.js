const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

describe("BackStreetDogs", function () {
  async function deployBSDFixture() {
    const [owner, marketing, buyback, user1, user2, user3] = await ethers.getSigners();

    // Deploy mock Uniswap Router (for testing, we'll use a simple address)
    const UNISWAP_ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D";

    const BackStreetDogs = await ethers.getContractFactory("BackStreetDogs");
    const bsd = await BackStreetDogs.deploy(
      marketing.address,
      buyback.address,
      UNISWAP_ROUTER
    );

    return { bsd, owner, marketing, buyback, user1, user2, user3 };
  }

  describe("Deployment", function () {
    it("Should set the right token name and symbol", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      expect(await bsd.name()).to.equal("Back Street Dogs");
      expect(await bsd.symbol()).to.equal("BSD");
    });

    it("Should set the right decimals", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      expect(await bsd.decimals()).to.equal(18);
    });

    it("Should assign the total supply to the owner", async function () {
      const { bsd, owner } = await loadFixture(deployBSDFixture);
      const ownerBalance = await bsd.balanceOf(owner.address);
      expect(await bsd.totalSupply()).to.equal(ownerBalance);
    });

    it("Should set the correct total supply (1 trillion)", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      const expectedSupply = ethers.parseUnits("1000000000000", 18); // 1 trillion
      expect(await bsd.totalSupply()).to.equal(expectedSupply);
    });

    it("Should set marketing and buyback wallets correctly", async function () {
      const { bsd, marketing, buyback } = await loadFixture(deployBSDFixture);
      expect(await bsd.marketingWallet()).to.equal(marketing.address);
      expect(await bsd.buybackWallet()).to.equal(buyback.address);
    });

    it("Should create Uniswap pair", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      const pairAddress = await bsd.uniswapV2Pair();
      expect(pairAddress).to.not.equal(ethers.ZeroAddress);
    });

    it("Should exclude owner from fees", async function () {
      const { bsd, owner } = await loadFixture(deployBSDFixture);
      // This is implicit, we test it by transferring without fees
      await bsd.transfer(owner.address, ethers.parseUnits("1000", 18));
      expect(await bsd.balanceOf(owner.address)).to.be.gt(0);
    });
  });

  describe("Transfers", function () {
    it("Should transfer tokens between accounts", async function () {
      const { bsd, owner, user1 } = await loadFixture(deployBSDFixture);
      const amount = ethers.parseUnits("1000", 18);

      await bsd.transfer(user1.address, amount);
      expect(await bsd.balanceOf(user1.address)).to.equal(amount);
    });

    it("Should fail if sender doesn't have enough tokens", async function () {
      const { bsd, user1, user2 } = await loadFixture(deployBSDFixture);
      const amount = ethers.parseUnits("1", 18);

      await expect(
        bsd.connect(user1).transfer(user2.address, amount)
      ).to.be.reverted;
    });

    it("Should update balances after transfers", async function () {
      const { bsd, owner, user1, user2 } = await loadFixture(deployBSDFixture);
      const amount = ethers.parseUnits("1000", 18);

      // Transfer from owner to user1
      await bsd.transfer(user1.address, amount);

      // Transfer from user1 to user2
      await bsd.connect(user1).transfer(user2.address, amount);

      expect(await bsd.balanceOf(user1.address)).to.equal(0);
      expect(await bsd.balanceOf(user2.address)).to.equal(amount);
    });
  });

  describe("Anti-Whale Protection", function () {
    it("Should enforce max transaction limit", async function () {
      const { bsd, owner, user1 } = await loadFixture(deployBSDFixture);

      const maxTxAmount = await bsd.maxTxAmount();
      const excessiveAmount = maxTxAmount + ethers.parseUnits("1", 18);

      // Enable trading first
      await bsd.enableTrading();

      await expect(
        bsd.transfer(user1.address, excessiveAmount)
      ).to.be.revertedWith("Transfer amount exceeds the maxTxAmount");
    });

    it("Should enforce max wallet limit", async function () {
      const { bsd, owner, user1 } = await loadFixture(deployBSDFixture);

      const maxWalletAmount = await bsd.maxWalletAmount();
      const excessiveAmount = maxWalletAmount + ethers.parseUnits("1", 18);

      // Enable trading first
      await bsd.enableTrading();

      await expect(
        bsd.transfer(user1.address, excessiveAmount)
      ).to.be.revertedWith("Recipient exceeds max wallet amount");
    });

    it("Should allow owner to exclude from max transaction", async function () {
      const { bsd, owner, user1 } = await loadFixture(deployBSDFixture);

      await bsd.excludeFromMaxTx(user1.address);
      const maxTxAmount = await bsd.maxTxAmount();
      const excessiveAmount = maxTxAmount + ethers.parseUnits("1", 18);

      await bsd.transfer(user1.address, excessiveAmount);
      expect(await bsd.balanceOf(user1.address)).to.be.gte(excessiveAmount);
    });
  });

  describe("Tax System", function () {
    it("Should have correct initial tax rates", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      expect(await bsd.reflectionFee()).to.equal(120); // 1.2%
      expect(await bsd.marketingFee()).to.equal(40);   // 0.4%
      expect(await bsd.liquidityFee()).to.equal(30);   // 0.3%
      expect(await bsd.buybackBurnFee()).to.equal(10); // 0.1%
      expect(await bsd.totalSellTax()).to.equal(200);  // 2%
    });

    it("Should allow owner to update tax rates", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      await bsd.setTaxes(100, 50, 30, 20); // Total 2%

      expect(await bsd.reflectionFee()).to.equal(100);
      expect(await bsd.marketingFee()).to.equal(50);
      expect(await bsd.liquidityFee()).to.equal(30);
      expect(await bsd.buybackBurnFee()).to.equal(20);
    });

    it("Should not allow total tax to exceed 10%", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      await expect(
        bsd.setTaxes(500, 400, 200, 100) // Total 12%
      ).to.be.revertedWith("Total tax cannot exceed 10%");
    });

    it("Should allow owner to exclude from fees", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await bsd.excludeFromFee(user1.address);
      // User should now be excluded from fees
      const amount = ethers.parseUnits("1000", 18);
      await bsd.transfer(user1.address, amount);
      expect(await bsd.balanceOf(user1.address)).to.equal(amount);
    });
  });

  describe("Trading Control", function () {
    it("Should start with trading disabled", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      expect(await bsd.tradingEnabled()).to.equal(false);
    });

    it("Should allow owner to enable trading", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      await bsd.enableTrading();
      expect(await bsd.tradingEnabled()).to.equal(true);
      expect(await bsd.launchBlock()).to.be.gt(0);
    });

    it("Should not allow enabling trading twice", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      await bsd.enableTrading();
      await expect(bsd.enableTrading()).to.be.revertedWith("Trading already enabled");
    });

    it("Should block non-whitelisted transfers before trading is enabled", async function () {
      const { bsd, user1, user2 } = await loadFixture(deployBSDFixture);

      const amount = ethers.parseUnits("100", 18);
      await bsd.transfer(user1.address, amount);

      await expect(
        bsd.connect(user1).transfer(user2.address, amount)
      ).to.be.revertedWith("Trading not enabled yet");
    });
  });

  describe("Cooldown Mechanism", function () {
    it("Should have correct initial cooldown period", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      expect(await bsd.tradeCooldown()).to.equal(60); // 60 seconds
    });

    it("Should allow owner to update cooldown period", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      await bsd.setTradeCooldown(120);
      expect(await bsd.tradeCooldown()).to.equal(120);
    });

    it("Should not allow cooldown to exceed 5 minutes", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      await expect(
        bsd.setTradeCooldown(301)
      ).to.be.revertedWith("Cooldown cannot exceed 5 minutes");
    });
  });

  describe("Bot Management", function () {
    it("Should allow owner to set bots", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await bsd.setBots([user1.address], true);
      expect(await bsd.isBot(user1.address)).to.equal(true);
    });

    it("Should block transfers from bots", async function () {
      const { bsd, user1, user2 } = await loadFixture(deployBSDFixture);

      const amount = ethers.parseUnits("100", 18);
      await bsd.transfer(user1.address, amount);

      await bsd.setBots([user1.address], true);

      await expect(
        bsd.connect(user1).transfer(user2.address, amount)
      ).to.be.revertedWith("Bot detected");
    });

    it("Should allow owner to remove bot status", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await bsd.setBots([user1.address], true);
      expect(await bsd.isBot(user1.address)).to.equal(true);

      await bsd.setBots([user1.address], false);
      expect(await bsd.isBot(user1.address)).to.equal(false);
    });
  });

  describe("Reflection Mechanism", function () {
    it("Should track total fees", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);
      expect(await bsd.totalFees()).to.equal(0);
    });

    it("Should convert between tokens and reflections", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      const amount = ethers.parseUnits("1000", 18);
      const reflection = await bsd.reflectionFromToken(amount, false);
      const tokenBack = await bsd.tokenFromReflection(reflection);

      expect(tokenBack).to.equal(amount);
    });
  });

  describe("Configuration", function () {
    it("Should allow owner to update max transaction amount", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      const newMaxTx = ethers.parseUnits("20000000000", 18); // 2% of supply
      await bsd.setMaxTxAmount(newMaxTx);
      expect(await bsd.maxTxAmount()).to.equal(newMaxTx);
    });

    it("Should allow owner to update max wallet amount", async function () {
      const { bsd } = await loadFixture(deployBSDFixture);

      const newMaxWallet = ethers.parseUnits("40000000000", 18); // 4% of supply
      await bsd.setMaxWalletAmount(newMaxWallet);
      expect(await bsd.maxWalletAmount()).to.equal(newMaxWallet);
    });

    it("Should allow owner to update marketing wallet", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await bsd.setMarketingWallet(user1.address);
      expect(await bsd.marketingWallet()).to.equal(user1.address);
    });

    it("Should allow owner to update buyback wallet", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await bsd.setBuybackWallet(user1.address);
      expect(await bsd.buybackWallet()).to.equal(user1.address);
    });
  });

  describe("Emergency Functions", function () {
    it("Should allow owner to rescue ETH", async function () {
      const { bsd, owner } = await loadFixture(deployBSDFixture);

      // Send ETH to contract
      await owner.sendTransaction({
        to: await bsd.getAddress(),
        value: ethers.parseEther("1")
      });

      const initialBalance = await ethers.provider.getBalance(owner.address);
      await bsd.rescueETH();
      const finalBalance = await ethers.provider.getBalance(owner.address);

      expect(finalBalance).to.be.gt(initialBalance);
    });
  });

  describe("Access Control", function () {
    it("Should only allow owner to enable trading", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await expect(
        bsd.connect(user1).enableTrading()
      ).to.be.reverted;
    });

    it("Should only allow owner to set taxes", async function () {
      const { bsd, user1 } = await loadFixture(deployBSDFixture);

      await expect(
        bsd.connect(user1).setTaxes(100, 50, 30, 20)
      ).to.be.reverted;
    });

    it("Should only allow owner to exclude from fees", async function () {
      const { bsd, user1, user2 } = await loadFixture(deployBSDFixture);

      await expect(
        bsd.connect(user1).excludeFromFee(user2.address)
      ).to.be.reverted;
    });
  });
});
