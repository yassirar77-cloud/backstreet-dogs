# Back Street Dogs (BSD) 🐕

**Community-First Memecoin with Reflections and Fair Launch**

Back Street Dogs is a feature-rich ERC-20 memecoin built on Ethereum with advanced tokenomics, reflection mechanism, and comprehensive security features. The project emphasizes community ownership, fair distribution, and long-term sustainability.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.20-blue)](https://soliditylang.org/)
[![Hardhat](https://img.shields.io/badge/Built%20with-Hardhat-yellow)](https://hardhat.org/)

## 🎯 Key Features

### Token Economics
- **Total Supply**: 1,000,000,000,000 (1 Trillion) BSD tokens
- **Fair Distribution**: No presale, public launch with locked liquidity
- **Reflection Mechanism**: Holders earn passive income from every transaction
- **Deflationary**: 10% initial burn + ongoing buyback and burn

### Tax Structure
- **Buy Tax**: 0% (No fees on purchases)
- **Sell Tax**: 2% distributed as:
  - 1.2% Reflections to all holders
  - 0.4% Marketing wallet
  - 0.3% Auto-liquidity
  - 0.1% Buyback and burn
- **Transfer Tax**: 0% (No fees on wallet-to-wallet transfers)

### Security Features
- ✅ OpenZeppelin security standards
- ✅ Anti-whale protection (max tx: 1%, max wallet: 3%)
- ✅ Trading cooldown (60 seconds between trades)
- ✅ Anti-bot protection for launch
- ✅ Liquidity locking for 12 months
- ✅ Founder token vesting (12 months linear)
- ✅ Audited codebase ready

## 📊 Token Distribution

| Allocation | Percentage | Amount | Lock Status |
|------------|-----------|---------|-------------|
| Initial Liquidity | 50% | 500B BSD | Locked 12 months |
| Marketing | 15% | 150B BSD | Unlocked |
| Community Rewards | 10% | 100B BSD | Unlocked |
| Founder Tokens | 10% | 100B BSD | Vested 12 months |
| Treasury | 5% | 50B BSD | Unlocked |
| Initial Burn | 10% | 100B BSD | Burned |

## 🏗️ Project Structure

```
backstreet-dogs/
├── contracts/
│   ├── BackStreetDogs.sol      # Main token contract with reflection
│   ├── TokenVesting.sol         # Vesting contract for founder tokens
│   └── LiquidityLock.sol        # LP token locking mechanism
├── scripts/
│   ├── deploy-testnet.js        # Testnet deployment script
│   └── deploy-mainnet.js        # Mainnet deployment script
├── test/
│   ├── BackStreetDogs.test.js   # Token contract tests
│   ├── TokenVesting.test.js     # Vesting contract tests
│   └── LiquidityLock.test.js    # Lock contract tests
├── hardhat.config.js            # Hardhat configuration
├── package.json                 # Dependencies
└── .env.example                 # Environment variables template
```

## 🚀 Getting Started

### Prerequisites

- Node.js v16 or higher
- npm or yarn
- MetaMask or another Web3 wallet

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yassirar77-cloud/backstreet-dogs.git
cd backstreet-dogs
```

2. Install dependencies:
```bash
npm install
```

3. Configure environment variables:
```bash
cp .env.example .env
```

Edit `.env` and fill in your values:
- `PRIVATE_KEY`: Your deployment wallet private key
- `MAINNET_RPC_URL`: Ethereum mainnet RPC URL (Alchemy/Infura)
- `SEPOLIA_RPC_URL`: Sepolia testnet RPC URL
- `ETHERSCAN_API_KEY`: For contract verification
- Wallet addresses for marketing, founder, treasury, etc.

### Compile Contracts

```bash
npm run compile
```

### Run Tests

```bash
npm test
```

## 📝 Deployment Guide

### Testnet Deployment (Sepolia)

1. Ensure you have Sepolia ETH in your wallet
2. Update `.env` with testnet configuration
3. Deploy:

```bash
npm run deploy:testnet
```

### Mainnet Deployment

**⚠️ IMPORTANT: Read carefully before mainnet deployment!**

1. **Preparation Checklist**:
   - [ ] Thoroughly tested on testnet
   - [ ] All wallet addresses verified
   - [ ] Sufficient ETH for gas fees (~0.5 ETH recommended)
   - [ ] Liquidity prepared (ETH for initial pool)
   - [ ] Marketing materials ready
   - [ ] Community informed

2. **Deploy to mainnet**:
```bash
npm run deploy:mainnet
```

3. **Post-Deployment Steps** (CRITICAL):

   a. **Add Liquidity** (within 15 minutes of deployment):
   ```
   - Go to Uniswap V2
   - Add liquidity with BSD and ETH
   - Note the LP token amount received
   ```

   b. **Lock LP Tokens** (immediately after adding liquidity):
   ```
   - Approve LiquidityLock contract to spend LP tokens
   - Call lockTokens() with 12-month unlock date
   - Verify lock was created successfully
   ```

   c. **Enable Trading** (once liquidity is locked):
   ```
   - Call enableTrading() on token contract
   - WARNING: This cannot be undone!
   - Trading will start immediately
   ```

   d. **Verify Contracts on Etherscan**:
   ```bash
   npx hardhat verify --network mainnet <TOKEN_ADDRESS> "MARKETING_WALLET" "BUYBACK_WALLET" "UNISWAP_ROUTER"
   npx hardhat verify --network mainnet <VESTING_ADDRESS> "TOKEN_ADDRESS"
   npx hardhat verify --network mainnet <LOCK_ADDRESS>
   ```

## 🧪 Testing

The project includes comprehensive test coverage:

```bash
# Run all tests
npm test

# Run with gas reporting
REPORT_GAS=true npm test

# Run with coverage
npx hardhat coverage
```

Test files cover:
- ✅ Token deployment and configuration
- ✅ Transfer mechanics and reflection
- ✅ Tax system and fee distribution
- ✅ Anti-whale protection
- ✅ Trading controls and bot detection
- ✅ Vesting schedules and releases
- ✅ Liquidity locking and withdrawals

## 🔐 Security Features

### Anti-Whale Protection
- Maximum transaction: 1% of total supply (10B BSD)
- Maximum wallet: 3% of total supply (30B BSD)
- Configurable by owner with safety limits

### Anti-Bot Mechanism
- First 3 blocks after launch are protected
- Suspicious transactions are flagged
- Owner can manually add/remove bot addresses

### Trading Controls
- Trading must be explicitly enabled
- 60-second cooldown between trades (configurable)
- Owner can exclude addresses from limits

### Ownership
- Uses OpenZeppelin Ownable for access control
- Critical functions restricted to owner
- Ownership can be transferred or renounced

## 💎 Reflection Mechanism

Back Street Dogs implements a reflection mechanism where holders automatically receive a portion of transaction fees:

- Every sell transaction generates a 1.2% reflection fee
- Fees are distributed proportionally to all holders
- No claiming required - reflections appear in wallet automatically
- Excluded addresses (contracts, CEXs) don't receive reflections

**Example**: If you hold 1% of circulating supply, you receive 1% of all reflection fees generated.

## 🔄 Tax Distribution

When a user sells BSD tokens:

1. **1.2%** goes to reflections (distributed to all holders)
2. **0.4%** goes to marketing wallet (for growth and development)
3. **0.3%** automatically added back to liquidity pool
4. **0.1%** goes to buyback wallet (for token burns)

This sustainable model ensures:
- ✅ Holders are rewarded for long-term holding
- ✅ Marketing funds for continuous growth
- ✅ Liquidity constantly increasing
- ✅ Deflationary pressure through burns

## 📞 Contract Interactions

### For Token Holders

**Check your reflection earnings:**
```solidity
balanceOf(address) // Returns current balance including reflections
totalFees() // Returns total fees distributed to holders
```

**Transfer tokens:**
```solidity
transfer(recipient, amount) // Standard ERC-20 transfer
```

### For Project Team

**Enable trading (one-time):**
```solidity
enableTrading() // Enables trading permanently
```

**Update tax rates:**
```solidity
setTaxes(reflection, marketing, liquidity, buyback) // Total must be ≤ 10%
```

**Manage bot list:**
```solidity
setBots([addresses], true/false) // Add or remove bot addresses
```

**Update limits:**
```solidity
setMaxTxAmount(amount) // Minimum 0.1% of supply
setMaxWalletAmount(amount) // Minimum 1% of supply
```

### For Founder (Vesting)

**Release vested tokens:**
```solidity
release(vestingScheduleId, amount) // Claim available tokens
```

**Check vested amount:**
```solidity
computeReleasableAmount(vestingScheduleId) // View claimable tokens
```

### For LP Lockers

**Lock LP tokens:**
```solidity
lockTokens(lpTokenAddress, amount, unlockDate) // Returns lock ID
```

**Withdraw after unlock:**
```solidity
withdrawTokens(lockId) // Withdraw unlocked LP tokens
```

**Extend lock:**
```solidity
extendLock(lockId, newUnlockDate) // Extend lock duration
```

## 🛣️ Roadmap

### Phase 1: Launch (Q1 2025)
- ✅ Smart contract development
- ✅ Security audit
- ✅ Testnet deployment and testing
- 🔄 Mainnet launch
- 🔄 Liquidity locking
- 🔄 CMC & CoinGecko listing

### Phase 2: Growth (Q2 2025)
- Community building
- Marketing campaigns
- Partnership announcements
- CEX listings
- NFT collection launch

### Phase 3: Expansion (Q3-Q4 2025)
- DeFi integrations
- Staking platform
- DAO governance
- Cross-chain bridge
- Ecosystem expansion

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## ⚠️ Disclaimer

Back Street Dogs (BSD) is a memecoin created for entertainment and community engagement. Cryptocurrency investments carry risk. Do your own research and never invest more than you can afford to lose. The team makes no guarantees about future value or returns.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the project
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📞 Contact & Community

- Twitter: [@BackStreetDogs](https://twitter.com/BackStreetDogs)
- Telegram: [t.me/BackStreetDogs](https://t.me/BackStreetDogs)
- Discord: [discord.gg/BackStreetDogs](https://discord.gg/BackStreetDogs)
- Website: [backstreetdogs.com](https://backstreetdogs.com)

---

**Built with ❤️ by the Back Street Dogs community**
