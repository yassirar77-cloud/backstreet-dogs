const hre = require("hardhat");
const { ethers } = require("hardhat");

async function main() {
  console.log("==========================================");
  console.log("Deploying Back Street Dogs to Testnet...");
  console.log("==========================================\n");

  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);
  console.log("Account balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)), "ETH\n");

  // Configuration - Replace with your actual addresses
  const MARKETING_WALLET = process.env.MARKETING_WALLET || deployer.address;
  const FOUNDER_WALLET = process.env.FOUNDER_WALLET || deployer.address;
  const TREASURY_WALLET = process.env.TREASURY_WALLET || deployer.address;
  const COMMUNITY_REWARDS_WALLET = process.env.COMMUNITY_REWARDS_WALLET || deployer.address;
  const BUYBACK_WALLET = deployer.address; // Can be same as marketing initially
  const UNISWAP_ROUTER = process.env.UNISWAP_ROUTER || "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D"; // Sepolia router may differ

  console.log("Configuration:");
  console.log("- Marketing Wallet:", MARKETING_WALLET);
  console.log("- Founder Wallet:", FOUNDER_WALLET);
  console.log("- Treasury Wallet:", TREASURY_WALLET);
  console.log("- Community Rewards Wallet:", COMMUNITY_REWARDS_WALLET);
  console.log("- Buyback Wallet:", BUYBACK_WALLET);
  console.log("- Uniswap Router:", UNISWAP_ROUTER);
  console.log();

  // Deploy BackStreetDogs Token
  console.log("Deploying BackStreetDogs Token...");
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
  await bsd.transfer(MARKETING_WALLET, marketingAmount);
  console.log("✓ Transferred marketing tokens");

  // Community Rewards
  await bsd.transfer(COMMUNITY_REWARDS_WALLET, communityAmount);
  console.log("✓ Transferred community rewards tokens");

  // Treasury
  await bsd.transfer(TREASURY_WALLET, treasuryAmount);
  console.log("✓ Transferred treasury tokens");

  // Founder tokens to vesting contract
  await bsd.transfer(vestingAddress, founderAmount);
  console.log("✓ Transferred founder tokens to vesting contract");

  // Create vesting schedule for founder (12 months linear vesting)
  const vestingStart = Math.floor(Date.now() / 1000);
  const vestingCliff = 0; // No cliff, start vesting immediately
  const vestingDuration = 365 * 24 * 60 * 60; // 12 months
  const slicePeriod = 24 * 60 * 60; // 1 day slices

  await vesting.createVestingSchedule(
    FOUNDER_WALLET,
    vestingStart,
    vestingCliff,
    vestingDuration,
    slicePeriod,
    false, // not revocable
    founderAmount
  );
  console.log("✓ Created vesting schedule for founder (12 months linear)");

  // Burn tokens
  await bsd.transfer("0x000000000000000000000000000000000000dEaD", burnAmount);
  console.log("✓ Burned 10% of tokens");

  // Exclude vesting and liquidity lock contracts from fees
  await bsd.excludeFromFee(vestingAddress);
  await bsd.excludeFromFee(liquidityLockAddress);
  console.log("✓ Excluded contracts from fees");

  console.log();
  console.log("==========================================");
  console.log("Deployment Summary");
  console.log("==========================================");
  console.log("BackStreetDogs Token:", bsdAddress);
  console.log("TokenVesting:", vestingAddress);
  console.log("LiquidityLock:", liquidityLockAddress);
  console.log("Uniswap V2 Pair:", await bsd.uniswapV2Pair());
  console.log();
  console.log("Deployer Balance:", ethers.formatUnits(await bsd.balanceOf(deployer.address), 18), "BSD");
  console.log("(This includes liquidity tokens - remember to add liquidity!)");
  console.log();
  console.log("IMPORTANT NEXT STEPS:");
  console.log("1. Add liquidity to Uniswap");
  console.log("2. Lock LP tokens using the LiquidityLock contract");
  console.log("3. Call enableTrading() on the token contract when ready");
  console.log("4. Verify contracts on Etherscan");
  console.log();
  console.log("Verification commands:");
  console.log(`npx hardhat verify --network sepolia ${bsdAddress} "${MARKETING_WALLET}" "${BUYBACK_WALLET}" "${UNISWAP_ROUTER}"`);
  console.log(`npx hardhat verify --network sepolia ${vestingAddress} "${bsdAddress}"`);
  console.log(`npx hardhat verify --network sepolia ${liquidityLockAddress}`);
  console.log("==========================================");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
