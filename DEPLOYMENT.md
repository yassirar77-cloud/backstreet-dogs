# Deployment Guide for Back Street Dogs (BSD)

This comprehensive guide will walk you through deploying the Back Street Dogs memecoin to Ethereum mainnet.

## Pre-Deployment Checklist

### 1. Technical Requirements

- [ ] Node.js v16+ installed
- [ ] All dependencies installed (`npm install`)
- [ ] Contracts compiled successfully (`npm run compile`)
- [ ] All tests passing (`npm test`)
- [ ] Hardhat config verified

### 2. Wallet & Accounts

- [ ] Deployment wallet with sufficient ETH (0.5-1 ETH for gas)
- [ ] Marketing wallet address confirmed
- [ ] Founder wallet address confirmed
- [ ] Treasury wallet address confirmed
- [ ] Community rewards wallet address confirmed
- [ ] All addresses verified (not typos, not exchange addresses)

### 3. Environment Configuration

- [ ] `.env` file created from `.env.example`
- [ ] Private key added (NEVER commit this!)
- [ ] Mainnet RPC URL configured (Alchemy/Infura)
- [ ] Etherscan API key added
- [ ] All wallet addresses added to `.env`

### 4. Liquidity Preparation

- [ ] Sufficient ETH for initial liquidity pool (recommended: 5-10 ETH)
- [ ] Calculated token amount for liquidity (500B BSD = 50% of supply)
- [ ] Target price per token calculated
- [ ] Uniswap V2 interface accessible

### 5. Testing & Verification

- [ ] Deployed and tested on Sepolia testnet
- [ ] Verified all features work correctly
- [ ] Tested token transfers, taxes, limits
- [ ] Tested vesting contract functionality
- [ ] Tested liquidity locking
- [ ] Code reviewed by team/auditor

### 6. Marketing & Community

- [ ] Website live
- [ ] Social media accounts created
- [ ] Community channels ready (Telegram, Discord)
- [ ] Marketing materials prepared
- [ ] Launch announcement ready
- [ ] CoinGecko/CMC applications prepared

## Deployment Steps

### Step 1: Final Verification

```bash
# Run all tests one final time
npm test

# Compile contracts
npm run compile

# Check gas estimates
REPORT_GAS=true npm test
```

### Step 2: Update Environment Variables

Edit your `.env` file:

```env
# Mainnet Configuration
MAINNET_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY
PRIVATE_KEY=your_private_key_without_0x_prefix

# Wallet Addresses (DOUBLE CHECK THESE!)
MARKETING_WALLET=0x...
FOUNDER_WALLET=0x...
TREASURY_WALLET=0x...
COMMUNITY_REWARDS_WALLET=0x...

# Etherscan API Key
ETHERSCAN_API_KEY=your_etherscan_api_key

# Uniswap Router (Mainnet)
UNISWAP_ROUTER=0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D
```

### Step 3: Deploy Contracts

```bash
npm run deploy:mainnet
```

**Expected output:**
```
==========================================
Deploying Back Street Dogs to Mainnet...
==========================================

Deploying contracts with account: 0x...
Account balance: X.XXX ETH

Configuration:
- Marketing Wallet: 0x...
- Founder Wallet: 0x...
[...]

✓ BackStreetDogs Token deployed to: 0x...
✓ TokenVesting Contract deployed to: 0x...
✓ LiquidityLock Contract deployed to: 0x...
[...]
```

**SAVE ALL CONTRACT ADDRESSES IMMEDIATELY!**

### Step 4: Verify Contracts on Etherscan

Wait 1-2 minutes for contracts to be indexed, then verify:

```bash
# Verify token contract
npx hardhat verify --network mainnet <TOKEN_ADDRESS> \
  "<MARKETING_WALLET>" \
  "<BUYBACK_WALLET>" \
  "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D"

# Verify vesting contract
npx hardhat verify --network mainnet <VESTING_ADDRESS> \
  "<TOKEN_ADDRESS>"

# Verify lock contract
npx hardhat verify --network mainnet <LOCK_ADDRESS>
```

### Step 5: Add Initial Liquidity

**⚠️ CRITICAL: Do this within 15 minutes of deployment!**

1. Go to [Uniswap V2 Interface](https://app.uniswap.org/#/add/v2)
2. Select BSD token (paste contract address)
3. Select ETH
4. Add liquidity:
   - BSD Amount: Your deployer balance (~500B BSD)
   - ETH Amount: Your chosen liquidity (e.g., 5 ETH)
5. Confirm transaction
6. **SAVE LP TOKEN ADDRESS** (shown in transaction receipt)
7. **SAVE LP TOKEN AMOUNT** (shown after adding liquidity)

### Step 6: Lock LP Tokens

**⚠️ CRITICAL: Do this immediately after adding liquidity!**

Using Etherscan or your preferred interface:

1. Go to the LiquidityLock contract on Etherscan
2. Navigate to "Write Contract"
3. Connect your wallet
4. First, approve LP tokens:
   - Go to LP token contract
   - Call `approve(LOCK_CONTRACT_ADDRESS, LP_AMOUNT)`
5. Then, lock tokens:
   - Call `lockTokens`:
     - `token`: LP token address
     - `amount`: Your LP token amount
     - `unlockDate`: Current timestamp + 31536000 (1 year in seconds)
   - Get current timestamp: `Math.floor(Date.now() / 1000)`
   - Calculate unlock: `currentTimestamp + 31536000`
6. Confirm transaction
7. **SAVE LOCK ID** from transaction logs

### Step 7: Verify Lock

Check that LP tokens are locked:

```solidity
// On LiquidityLock contract
getLock(lockId) // Should show your lock details
isUnlocked(lockId) // Should return false
getTimeUntilUnlock(lockId) // Should return ~31536000 seconds
```

### Step 8: Enable Trading

**⚠️ WARNING: This action is PERMANENT and CANNOT be undone!**

Only proceed when:
- [ ] Liquidity is added
- [ ] LP tokens are locked
- [ ] All verifications complete
- [ ] Team is ready
- [ ] Community is informed

Enable trading:

1. Go to BackStreetDogs contract on Etherscan
2. Navigate to "Write Contract"
3. Connect wallet (owner)
4. Call `enableTrading()`
5. Confirm transaction

**Trading is now LIVE!**

### Step 9: Post-Launch Verification

Immediately verify:

```bash
# Check trading is enabled
cast call <TOKEN_ADDRESS> "tradingEnabled()" --rpc-url $MAINNET_RPC_URL
# Should return: true

# Check launch block
cast call <TOKEN_ADDRESS> "launchBlock()" --rpc-url $MAINNET_RPC_URL
# Should return: current block number

# Check LP lock
cast call <LOCK_ADDRESS> "getLock(uint256)" 1 --rpc-url $MAINNET_RPC_URL
# Should show lock details
```

### Step 10: Post-Launch Marketing

1. **Announce on all channels:**
   - Twitter announcement
   - Telegram announcement
   - Discord announcement
   - Website update

2. **Submit to tracking sites:**
   - [Etherscan Token Tracker](https://etherscan.io/token-search)
   - [CoinGecko](https://www.coingecko.com/en/coins/new)
   - [CoinMarketCap](https://coinmarketcap.com/request/)
   - [DexTools](https://www.dextools.io/)
   - [DexScreener](https://dexscreener.com/)

3. **Update token information:**
   - Add logo to Etherscan
   - Update token description
   - Add social links
   - Verify Uniswap info

4. **Monitor initial trading:**
   - Watch for bot activity
   - Check price action
   - Monitor liquidity
   - Respond to community questions

## Troubleshooting

### Issue: Deployment fails with "insufficient funds"

**Solution:** Ensure you have enough ETH for gas. Mainnet gas can be expensive during high activity.

### Issue: Verification fails

**Solution:**
- Wait a few minutes for Etherscan to index
- Ensure constructor arguments are correct
- Check you're using the exact same compiler version and settings

### Issue: Cannot add liquidity

**Solution:**
- Ensure you've approved the Uniswap router to spend tokens
- Check you have enough tokens and ETH
- Verify trading is not enabled yet (should be disabled)

### Issue: LP tokens won't lock

**Solution:**
- Ensure you've approved the LiquidityLock contract
- Check unlock date is in the future
- Verify you have the LP tokens in your wallet

### Issue: Bot activity detected

**Solution:**
- Use the `setBots` function to blacklist bot addresses
- First 3 blocks are automatically protected
- Monitor and act quickly

## Emergency Procedures

### If something goes wrong BEFORE enabling trading:

1. **DO NOT enable trading**
2. Contact your security auditor
3. Review the issue
4. If critical, consider redeploying
5. Communicate with community

### If something goes wrong AFTER enabling trading:

1. **Remain calm**
2. Assess the severity
3. Use emergency functions if needed:
   - `setBots()` to block malicious addresses
   - `rescueETH()` if ETH is stuck
   - `rescueTokens()` if other tokens are stuck
4. Communicate transparently with community
5. Document the issue and resolution

## Post-Launch Checklist

Week 1:
- [ ] Monitor trading activity daily
- [ ] Respond to community questions
- [ ] Track marketing campaign performance
- [ ] Submit to additional tracking sites
- [ ] Prepare weekly update

Month 1:
- [ ] Review tokenomics performance
- [ ] Analyze holder distribution
- [ ] Gather community feedback
- [ ] Plan next phase of roadmap
- [ ] Consider CEX listings

## Security Best Practices

1. **Never share your private key**
2. **Use a hardware wallet for owner operations**
3. **Keep backup of all contract addresses**
4. **Document all transactions**
5. **Use multi-sig for critical operations** (consider upgrading)
6. **Regular security audits**
7. **Monitor contract for unusual activity**
8. **Keep emergency contacts ready**

## Support

If you encounter issues during deployment:

1. Check this guide first
2. Review the main README
3. Check Hardhat/Solidity documentation
4. Consult with your technical team
5. Reach out to community developers

## Legal Disclaimer

This deployment guide is provided for informational purposes only. The deployer assumes all responsibility for:

- Regulatory compliance in their jurisdiction
- Security of private keys and funds
- Accuracy of configuration
- Post-launch management
- Community commitments

Always consult with legal and financial advisors before launching a cryptocurrency token.

---

**Good luck with your launch! 🚀**

Built with ❤️ by the Back Street Dogs community
