const hre = require("hardhat");
const { ethers } = require("hardhat");

async function main() {
  console.log("==========================================");
  console.log("⚠️  MAINNET DEPLOYMENT - FINAL CHECK ⚠️");
  console.log("==========================================\n");

  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);
  console.log("Account balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH\n");

  // Configuration - MUST be set in .env for mainnet
  const MARKETING_WALLET = process.env.MARKETING_WALLET;
  const FOUNDER_WALLET = process.env.FOUNDER_WALLET;
  const TREASURY_WALLET = process.env.TREASURY_WALLET;
  const COMMUNITY_REWARDS_WALLET = process.env.COMMUNITY_REWARDS_WALLET;
  const BUYBACK_WALLET = MARKETING_WALLET; // Can be same as marketing initially
  const UNISWAP_ROUTER = process.env.UNISWAP_ROUTER || "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D";

  // Validate all addresses are set
  if (!MARKETING_WALLET || !FOUNDER_WALLET || !TREASURY_WALLET || !COMMUNITY_REWARDS_WALLET) {
    console.error("❌ ERROR: All wallet addresses must be set in .env file!");
    console.error("Required: MARKETING_WALLET, FOUNDER_WALLET, TREASURY_WALLET, COMMUNITY_REWARDS_WALLET");
    process.exit(1);
  }

  // Validate addresses are valid
  const addresses = [MARKETING_WALLET, FOUNDER_WALLET, TREASURY_WALLET, COMMUNITY_REWARDS_WALLET];
  for (const addr of addresses) {
    if (!ethers.isAddress(addr)) {
      console.error(`❌ ERROR: Invalid address: ${addr}`);
      process.exit(1);
    }
  }

  console.log("Configuration:");
  console.log("- Marketing Wallet:", MARKETING_WALLET);
  console.log("- Founder Wallet:", FOUNDER_WALLET);
  console.log("- Treasury Wallet:", TREASURY_WALLET);
  console.log("- Community Rewards Wallet:", COMMUNITY_REWARDS_WALLET);
  console.log("- Buyback Wallet:", BUYBACK_WALLET);
  console.log("- Uniswap Router:", UNISWAP_ROUTER);
  console.log();

  // Final confirmation
  console.log("⚠️  WARNING: This will deploy to MAINNET!");
  console.log("⚠️  Make sure you have:");
  console.log("   - Verified all wallet addresses");
  console.log("   - Tested on testnet first");
  console.log("   - Sufficient ETH for gas fees");
  console.log("   - Prepared liquidity for Uniswap");
  console.log();

  // Wait 10 seconds for user to cancel if needed
  console.log("Deployment will start in 10 seconds... (Press Ctrl+C to cancel)");
  await new Promise(resolve => setTimeout(resolve, 10000));

  // Deploy BackStreetDogs Token
  console.log("\nDeploying BackStreetDogs Token...");
  const BackStreetDogs = await ethers.getContractFactory("BackStreetDogs");
  const bsd = await BackStreetDogs.deploy(
    MARKETING_WALLET,
    BUYBACK_WALLET,
    UNISWAP_ROUTER
  );
  await bsd.waitForDeployment();
  const bsdAddress = await bsd.getAddress();
  console.log("✓ BackStreetDogs Token deployed to:", bsdAddress);
  console.log("  Uniswap Pair:", await bsd.uniswapV2Pair());
  console.log();

  // Deploy TokenVesting Contract
  console.log("Deploying TokenVesting Contract...");
  const TokenVesting = await ethers.getContractFactory("TokenVesting");
  const vesting = await TokenVesting.deploy(bsdAddress);
  await vesting.waitForDeployment();
  const vestingAddress = await vesting.getAddress();
  console.log("✓ TokenVesting Contract deployed to:", vestingAddress);
  console.log();

  // Deploy LiquidityLock Contract
  console.log("Deploying LiquidityLock Contract...");
  const LiquidityLock = await ethers.getContractFactory("LiquidityLock");
  const liquidityLock = await LiquidityLock.deploy();
  await liquidityLock.waitForDeployment();
  const liquidityLockAddress = await liquidityLock.getAddress();
  console.log("✓ LiquidityLock Contract deployed to:", liquidityLockAddress);
  console.log();

  // Token Distribution
  console.log("Setting up token distribution...");
  const totalSupply = await bsd.totalSupply();
  console.log("Total Supply:", ethers.formatUnits(totalSupply, 18), "BSD");

  // Calculate distribution amounts
  const liquidityAmount = totalSupply * 50n / 100n; // 50% for initial liquidity
  const founderAmount = totalSupply * 10n / 100n;   // 10% for founder (vested)
  const marketingAmount = totalSupply * 15n / 100n; // 15% for marketing
  const communityAmount = totalSupply * 10n / 100n; // 10% for community rewards
  const treasuryAmount = totalSupply * 5n / 100n;   // 5% for treasury
  const burnAmount = totalSupply * 10n / 100n;      // 10% immediate burn

  console.log("\nDistribution Plan:");
  console.log("- Liquidity (50%):", ethers.formatUnits(liquidityAmount, 18), "BSD");
  console.log("- Founder Vested (10%):", ethers.formatUnits(founderAmount, 18), "BSD");
  console.log("- Marketing (15%):", ethers.formatUnits(marketingAmount, 18), "BSD");
  console.log("- Community Rewards (10%):", ethers.formatUnits(communityAmount, 18), "BSD");
  console.log("- Treasury (5%):", ethers.formatUnits(treasuryAmount, 18), "BSD");
  console.log("- Burn (10%):", ethers.formatUnits(burnAmount, 18), "BSD");
  console.log();

  // Transfer tokens for distribution
  console.log("Transferring tokens...");

  // Marketing
  const tx1 = await bsd.transfer(MARKETING_WALLET, marketingAmount);
  await tx1.wait();
  console.log("✓ Transferred marketing tokens");

  // Community Rewards
  const tx2 = await bsd.transfer(COMMUNITY_REWARDS_WALLET, communityAmount);
  await tx2.wait();
  console.log("✓ Transferred community rewards tokens");

  // Treasury
  const tx3 = await bsd.transfer(TREASURY_WALLET, treasuryAmount);
  await tx3.wait();
  console.log("✓ Transferred treasury tokens");

  // Founder tokens to vesting contract
  const tx4 = await bsd.transfer(vestingAddress, founderAmount);
  await tx4.wait();
  console.log("✓ Transferred founder tokens to vesting contract");

  // Create vesting schedule for founder (12 months linear vesting)
  const vestingStart = Math.floor(Date.now() / 1000);
  const vestingCliff = 0; // No cliff, start vesting immediately
  const vestingDuration = 365 * 24 * 60 * 60; // 12 months
  const slicePeriod = 24 * 60 * 60; // 1 day slices

  const tx5 = await vesting.createVestingSchedule(
    FOUNDER_WALLET,
    vestingStart,
    vestingCliff,
    vestingDuration,
    slicePeriod,
    false, // not revocable
    founderAmount
  );
  await tx5.wait();
  console.log("✓ Created vesting schedule for founder (12 months linear)");

  // Burn tokens
  const tx6 = await bsd.transfer("0x000000000000000000000000000000000000dEaD", burnAmount);
  await tx6.wait();
  console.log("✓ Burned 10% of tokens");

  // Exclude vesting and liquidity lock contracts from fees
  const tx7 = await bsd.excludeFromFee(vestingAddress);
  await tx7.wait();
  const tx8 = await bsd.excludeFromFee(liquidityLockAddress);
  await tx8.wait();
  console.log("✓ Excluded contracts from fees");

  console.log();
  console.log("==========================================");
  console.log("🎉 MAINNET DEPLOYMENT SUCCESSFUL!");
  console.log("==========================================");
  console.log("BackStreetDogs Token:", bsdAddress);
  console.log("TokenVesting:", vestingAddress);
  console.log("LiquidityLock:", liquidityLockAddress);
  console.log("Uniswap V2 Pair:", await bsd.uniswapV2Pair());
  console.log();
  console.log("Deployer Balance:", ethers.formatUnits(await bsd.balanceOf(deployer.address), 18), "BSD");
  console.log("(This includes liquidity tokens)");
  console.log();
  console.log("📋 CRITICAL NEXT STEPS (IN ORDER):");
  console.log("==========================================");
  console.log("1. Add liquidity to Uniswap:");
  console.log("   - Token:", bsdAddress);
  console.log("   - Pair:", await bsd.uniswapV2Pair());
  console.log("   - Amount:", ethers.formatUnits(liquidityAmount, 18), "BSD");
  console.log();
  console.log("2. Lock LP tokens for 12 months:");
  console.log("   - Use LiquidityLock contract:", liquidityLockAddress);
  console.log("   - Unlock date:", new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString());
  console.log();
  console.log("3. Enable trading:");
  console.log("   - Call: bsd.enableTrading()");
  console.log("   - WARNING: This cannot be undone!");
  console.log();
  console.log("4. Verify contracts on Etherscan:");
  console.log(`   npx hardhat verify --network mainnet ${bsdAddress} "${MARKETING_WALLET}" "${BUYBACK_WALLET}" "${UNISWAP_ROUTER}"`);
  console.log(`   npx hardhat verify --network mainnet ${vestingAddress} "${bsdAddress}"`);
  console.log(`   npx hardhat verify --network mainnet ${liquidityLockAddress}`);
  console.log();
  console.log("5. Update token information:");
  console.log("   - Add logo to Etherscan");
  console.log("   - Submit to CoinGecko/CoinMarketCap");
  console.log("   - Update social media");
  console.log("==========================================");

  // Save deployment info
  const deploymentInfo = {
    network: "mainnet",
    timestamp: new Date().toISOString(),
    deployer: deployer.address,
    contracts: {
      BackStreetDogs: bsdAddress,
      TokenVesting: vestingAddress,
      LiquidityLock: liquidityLockAddress,
      UniswapV2Pair: await bsd.uniswapV2Pair()
    },
    wallets: {
      marketing: MARKETING_WALLET,
      founder: FOUNDER_WALLET,
      treasury: TREASURY_WALLET,
      communityRewards: COMMUNITY_REWARDS_WALLET,
      buyback: BUYBACK_WALLET
    }
  };

  console.log("\n📄 Deployment Info (save this):");
  console.log(JSON.stringify(deploymentInfo, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
