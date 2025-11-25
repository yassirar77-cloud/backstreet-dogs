// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Context.sol";
import "@openzeppelin/contracts/utils/Address.sol";

interface IUniswapV2Factory {
    function createPair(address tokenA, address tokenB) external returns (address pair);
}

interface IUniswapV2Router02 {
    function factory() external pure returns (address);
    function WETH() external pure returns (address);
    function addLiquidityETH(
        address token,
        uint amountTokenDesired,
        uint amountTokenMin,
        uint amountETHMin,
        address to,
        uint deadline
    ) external payable returns (uint amountToken, uint amountETH, uint liquidity);
    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint amountIn,
        uint amountOutMin,
        address[] calldata path,
        address to,
        uint deadline
    ) external;
}

/**
 * @title BackStreetDogs
 * @dev ERC-20 token with reflection mechanism, tax system, and anti-whale protection
 */
contract BackStreetDogs is Context, IERC20, Ownable {
    using Address for address payable;

    // Token info
    string private constant _name = "Back Street Dogs";
    string private constant _symbol = "BSD";
    uint8 private constant _decimals = 18;

    // Supply constants
    uint256 private constant _totalSupply = 1_000_000_000_000 * 10**_decimals; // 1 trillion
    uint256 private constant MAX = ~uint256(0);
    uint256 private _rTotal = (MAX - (MAX % _totalSupply));
    uint256 private _tFeeTotal;

    // Balances
    mapping(address => uint256) private _rOwned;
    mapping(address => uint256) private _tOwned;
    mapping(address => mapping(address => uint256)) private _allowances;

    // Exclusions
    mapping(address => bool) private _isExcludedFromFee;
    mapping(address => bool) private _isExcludedFromReward;
    mapping(address => bool) private _isExcludedFromMaxTx;
    mapping(address => bool) private _isExcludedFromMaxWallet;
    address[] private _excluded;

    // Tax structure (in basis points, 100 = 1%)
    uint256 public reflectionFee = 120; // 1.2%
    uint256 public marketingFee = 40;   // 0.4%
    uint256 public liquidityFee = 30;   // 0.3%
    uint256 public buybackBurnFee = 10; // 0.1%
    uint256 public totalSellTax = 200;  // 2%

    uint256 private _previousReflectionFee = reflectionFee;
    uint256 private _previousMarketingFee = marketingFee;
    uint256 private _previousLiquidityFee = liquidityFee;
    uint256 private _previousBuybackBurnFee = buybackBurnFee;

    // Wallets
    address public marketingWallet;
    address public buybackWallet;

    // Anti-whale limits
    uint256 public maxTxAmount = _totalSupply / 100; // 1% of total supply
    uint256 public maxWalletAmount = _totalSupply * 3 / 100; // 3% of total supply

    // Cooldown
    mapping(address => uint256) private _lastTrade;
    uint256 public tradeCooldown = 60; // 60 seconds

    // Anti-bot
    uint256 public launchBlock;
    uint256 public antiBlockCount = 3; // First 3 blocks are protected
    bool public tradingEnabled = false;
    mapping(address => bool) public isBot;

    // Uniswap
    IUniswapV2Router02 public uniswapV2Router;
    address public uniswapV2Pair;
    bool inSwapAndLiquify;
    bool public swapAndLiquifyEnabled = true;
    uint256 public swapTokensAtAmount = _totalSupply / 10000; // 0.01% of supply

    // Events
    event SwapAndLiquifyEnabledUpdated(bool enabled);
    event SwapAndLiquify(uint256 tokensSwapped, uint256 ethReceived, uint256 tokensIntoLiquidity);
    event TradingEnabled(uint256 blockNumber);
    event BotDetected(address indexed account);
    event BotRemoved(address indexed account);

    modifier lockTheSwap {
        inSwapAndLiquify = true;
        _;
        inSwapAndLiquify = false;
    }

    constructor(
        address _marketingWallet,
        address _buybackWallet,
        address _uniswapRouter
    ) Ownable(msg.sender) {
        require(_marketingWallet != address(0), "Marketing wallet cannot be zero address");
        require(_buybackWallet != address(0), "Buyback wallet cannot be zero address");
        require(_uniswapRouter != address(0), "Router cannot be zero address");

        marketingWallet = _marketingWallet;
        buybackWallet = _buybackWallet;

        _rOwned[_msgSender()] = _rTotal;

        // Initialize Uniswap
        uniswapV2Router = IUniswapV2Router02(_uniswapRouter);
        uniswapV2Pair = IUniswapV2Factory(uniswapV2Router.factory())
            .createPair(address(this), uniswapV2Router.WETH());

        // Exclude from fees and limits
        _isExcludedFromFee[owner()] = true;
        _isExcludedFromFee[address(this)] = true;
        _isExcludedFromFee[marketingWallet] = true;
        _isExcludedFromFee[buybackWallet] = true;

        _isExcludedFromMaxTx[owner()] = true;
        _isExcludedFromMaxTx[address(this)] = true;
        _isExcludedFromMaxTx[marketingWallet] = true;
        _isExcludedFromMaxTx[buybackWallet] = true;

        _isExcludedFromMaxWallet[owner()] = true;
        _isExcludedFromMaxWallet[address(this)] = true;
        _isExcludedFromMaxWallet[uniswapV2Pair] = true;
        _isExcludedFromMaxWallet[marketingWallet] = true;
        _isExcludedFromMaxWallet[buybackWallet] = true;

        emit Transfer(address(0), _msgSender(), _totalSupply);
    }

    // ERC-20 Standard Functions
    function name() public pure returns (string memory) {
        return _name;
    }

    function symbol() public pure returns (string memory) {
        return _symbol;
    }

    function decimals() public pure returns (uint8) {
        return _decimals;
    }

    function totalSupply() public pure override returns (uint256) {
        return _totalSupply;
    }

    function balanceOf(address account) public view override returns (uint256) {
        if (_isExcludedFromReward[account]) return _tOwned[account];
        return tokenFromReflection(_rOwned[account]);
    }

    function transfer(address recipient, uint256 amount) public override returns (bool) {
        _transfer(_msgSender(), recipient, amount);
        return true;
    }

    function allowance(address owner, address spender) public view override returns (uint256) {
        return _allowances[owner][spender];
    }

    function approve(address spender, uint256 amount) public override returns (bool) {
        _approve(_msgSender(), spender, amount);
        return true;
    }

    function transferFrom(address sender, address recipient, uint256 amount) public override returns (bool) {
        _transfer(sender, recipient, amount);
        uint256 currentAllowance = _allowances[sender][_msgSender()];
        require(currentAllowance >= amount, "ERC20: transfer amount exceeds allowance");
        unchecked {
            _approve(sender, _msgSender(), currentAllowance - amount);
        }
        return true;
    }

    function increaseAllowance(address spender, uint256 addedValue) public virtual returns (bool) {
        _approve(_msgSender(), spender, _allowances[_msgSender()][spender] + addedValue);
        return true;
    }

    function decreaseAllowance(address spender, uint256 subtractedValue) public virtual returns (bool) {
        uint256 currentAllowance = _allowances[_msgSender()][spender];
        require(currentAllowance >= subtractedValue, "ERC20: decreased allowance below zero");
        unchecked {
            _approve(_msgSender(), spender, currentAllowance - subtractedValue);
        }
        return true;
    }

    // Reflection Functions
    function totalFees() public view returns (uint256) {
        return _tFeeTotal;
    }

    function tokenFromReflection(uint256 rAmount) public view returns(uint256) {
        require(rAmount <= _rTotal, "Amount must be less than total reflections");
        uint256 currentRate = _getRate();
        return rAmount / currentRate;
    }

    function reflectionFromToken(uint256 tAmount, bool deductTransferFee) public view returns(uint256) {
        require(tAmount <= _totalSupply, "Amount must be less than supply");
        if (!deductTransferFee) {
            (uint256 rAmount,,,,,) = _getValues(tAmount);
            return rAmount;
        } else {
            (,uint256 rTransferAmount,,,,) = _getValues(tAmount);
            return rTransferAmount;
        }
    }

    // Exclusion Functions
    function excludeFromReward(address account) public onlyOwner {
        require(!_isExcludedFromReward[account], "Account is already excluded");
        if(_rOwned[account] > 0) {
            _tOwned[account] = tokenFromReflection(_rOwned[account]);
        }
        _isExcludedFromReward[account] = true;
        _excluded.push(account);
    }

    function includeInReward(address account) external onlyOwner {
        require(_isExcludedFromReward[account], "Account is not excluded");
        for (uint256 i = 0; i < _excluded.length; i++) {
            if (_excluded[i] == account) {
                _excluded[i] = _excluded[_excluded.length - 1];
                _tOwned[account] = 0;
                _isExcludedFromReward[account] = false;
                _excluded.pop();
                break;
            }
        }
    }

    function excludeFromFee(address account) public onlyOwner {
        _isExcludedFromFee[account] = true;
    }

    function includeInFee(address account) public onlyOwner {
        _isExcludedFromFee[account] = false;
    }

    function excludeFromMaxTx(address account) public onlyOwner {
        _isExcludedFromMaxTx[account] = true;
    }

    function includeInMaxTx(address account) public onlyOwner {
        _isExcludedFromMaxTx[account] = false;
    }

    function excludeFromMaxWallet(address account) public onlyOwner {
        _isExcludedFromMaxWallet[account] = true;
    }

    function includeInMaxWallet(address account) public onlyOwner {
        _isExcludedFromMaxWallet[account] = false;
    }

    // Configuration Functions
    function setTaxes(
        uint256 _reflectionFee,
        uint256 _marketingFee,
        uint256 _liquidityFee,
        uint256 _buybackBurnFee
    ) external onlyOwner {
        require(_reflectionFee + _marketingFee + _liquidityFee + _buybackBurnFee <= 1000, "Total tax cannot exceed 10%");
        reflectionFee = _reflectionFee;
        marketingFee = _marketingFee;
        liquidityFee = _liquidityFee;
        buybackBurnFee = _buybackBurnFee;
        totalSellTax = _reflectionFee + _marketingFee + _liquidityFee + _buybackBurnFee;
    }

    function setMaxTxAmount(uint256 _maxTxAmount) external onlyOwner {
        require(_maxTxAmount >= _totalSupply / 1000, "Max tx must be at least 0.1% of supply");
        maxTxAmount = _maxTxAmount;
    }

    function setMaxWalletAmount(uint256 _maxWalletAmount) external onlyOwner {
        require(_maxWalletAmount >= _totalSupply / 100, "Max wallet must be at least 1% of supply");
        maxWalletAmount = _maxWalletAmount;
    }

    function setTradeCooldown(uint256 _tradeCooldown) external onlyOwner {
        require(_tradeCooldown <= 300, "Cooldown cannot exceed 5 minutes");
        tradeCooldown = _tradeCooldown;
    }

    function setMarketingWallet(address _marketingWallet) external onlyOwner {
        require(_marketingWallet != address(0), "Marketing wallet cannot be zero address");
        marketingWallet = _marketingWallet;
    }

    function setBuybackWallet(address _buybackWallet) external onlyOwner {
        require(_buybackWallet != address(0), "Buyback wallet cannot be zero address");
        buybackWallet = _buybackWallet;
    }

    function setSwapTokensAtAmount(uint256 _swapTokensAtAmount) external onlyOwner {
        swapTokensAtAmount = _swapTokensAtAmount;
    }

    function setSwapAndLiquifyEnabled(bool _enabled) public onlyOwner {
        swapAndLiquifyEnabled = _enabled;
        emit SwapAndLiquifyEnabledUpdated(_enabled);
    }

    // Trading Control
    function enableTrading() external onlyOwner {
        require(!tradingEnabled, "Trading already enabled");
        tradingEnabled = true;
        launchBlock = block.number;
        emit TradingEnabled(block.number);
    }

    // Bot Management
    function setBots(address[] calldata accounts, bool state) external onlyOwner {
        for(uint256 i = 0; i < accounts.length; i++) {
            isBot[accounts[i]] = state;
            if (state) {
                emit BotDetected(accounts[i]);
            } else {
                emit BotRemoved(accounts[i]);
            }
        }
    }

    // Transfer Function
    function _transfer(address from, address to, uint256 amount) private {
        require(from != address(0), "ERC20: transfer from the zero address");
        require(to != address(0), "ERC20: transfer to the zero address");
        require(amount > 0, "Transfer amount must be greater than zero");
        require(!isBot[from] && !isBot[to], "Bot detected");

        // Check if trading is enabled
        if (!tradingEnabled) {
            require(_isExcludedFromFee[from] || _isExcludedFromFee[to], "Trading not enabled yet");
        }

        // Anti-bot: block suspicious transactions in first blocks
        if (launchBlock > 0 && block.number < launchBlock + antiBlockCount) {
            if (from == uniswapV2Pair && to != address(uniswapV2Router) && !_isExcludedFromFee[to]) {
                isBot[to] = true;
                emit BotDetected(to);
            }
        }

        // Max transaction amount
        if (!_isExcludedFromMaxTx[from] && !_isExcludedFromMaxTx[to]) {
            require(amount <= maxTxAmount, "Transfer amount exceeds the maxTxAmount");
        }

        // Max wallet amount
        if (!_isExcludedFromMaxWallet[to]) {
            require(balanceOf(to) + amount <= maxWalletAmount, "Recipient exceeds max wallet amount");
        }

        // Cooldown between trades
        if (from == uniswapV2Pair || to == uniswapV2Pair) {
            if (!_isExcludedFromFee[from] && !_isExcludedFromFee[to]) {
                require(block.timestamp >= _lastTrade[from] + tradeCooldown, "Cooldown period active");
                require(block.timestamp >= _lastTrade[to] + tradeCooldown, "Cooldown period active");
                _lastTrade[from] = block.timestamp;
                _lastTrade[to] = block.timestamp;
            }
        }

        // Swap and liquify
        uint256 contractTokenBalance = balanceOf(address(this));
        bool overMinTokenBalance = contractTokenBalance >= swapTokensAtAmount;
        if (
            overMinTokenBalance &&
            !inSwapAndLiquify &&
            from != uniswapV2Pair &&
            swapAndLiquifyEnabled
        ) {
            contractTokenBalance = swapTokensAtAmount;
            swapAndLiquify(contractTokenBalance);
        }

        // Determine if fees should be taken
        bool takeFee = true;
        if (_isExcludedFromFee[from] || _isExcludedFromFee[to]) {
            takeFee = false;
        }

        // Take fees only on sells (transfers to the pair)
        bool isSell = to == uniswapV2Pair;
        bool isBuy = from == uniswapV2Pair;

        // No fees on buys and transfers, only on sells
        if (!isSell) {
            takeFee = false;
        }

        _tokenTransfer(from, to, amount, takeFee);
    }

    function swapAndLiquify(uint256 contractTokenBalance) private lockTheSwap {
        // Calculate distribution
        uint256 totalTax = reflectionFee + marketingFee + liquidityFee + buybackBurnFee;
        if (totalTax == 0) return;

        uint256 liquidityTokens = contractTokenBalance * liquidityFee / totalTax / 2;
        uint256 tokensToSwap = contractTokenBalance - liquidityTokens;

        uint256 initialBalance = address(this).balance;
        swapTokensForEth(tokensToSwap);
        uint256 newBalance = address(this).balance - initialBalance;

        uint256 liquidityETH = newBalance * liquidityFee / totalTax / 2;
        uint256 marketingETH = newBalance * marketingFee / totalTax;
        uint256 buybackETH = newBalance * buybackBurnFee / totalTax;

        // Add liquidity
        if (liquidityTokens > 0 && liquidityETH > 0) {
            addLiquidity(liquidityTokens, liquidityETH);
            emit SwapAndLiquify(liquidityTokens, liquidityETH, liquidityTokens);
        }

        // Send to marketing wallet
        if (marketingETH > 0) {
            payable(marketingWallet).sendValue(marketingETH);
        }

        // Send to buyback wallet
        if (buybackETH > 0) {
            payable(buybackWallet).sendValue(buybackETH);
        }
    }

    function swapTokensForEth(uint256 tokenAmount) private {
        address[] memory path = new address[](2);
        path[0] = address(this);
        path[1] = uniswapV2Router.WETH();

        _approve(address(this), address(uniswapV2Router), tokenAmount);

        uniswapV2Router.swapExactTokensForETHSupportingFeeOnTransferTokens(
            tokenAmount,
            0,
            path,
            address(this),
            block.timestamp
        );
    }

    function addLiquidity(uint256 tokenAmount, uint256 ethAmount) private {
        _approve(address(this), address(uniswapV2Router), tokenAmount);

        uniswapV2Router.addLiquidityETH{value: ethAmount}(
            address(this),
            tokenAmount,
            0,
            0,
            owner(),
            block.timestamp
        );
    }

    function _tokenTransfer(address sender, address recipient, uint256 amount, bool takeFee) private {
        if (!takeFee) removeAllFee();

        if (_isExcludedFromReward[sender] && !_isExcludedFromReward[recipient]) {
            _transferFromExcluded(sender, recipient, amount);
        } else if (!_isExcludedFromReward[sender] && _isExcludedFromReward[recipient]) {
            _transferToExcluded(sender, recipient, amount);
        } else if (_isExcludedFromReward[sender] && _isExcludedFromReward[recipient]) {
            _transferBothExcluded(sender, recipient, amount);
        } else {
            _transferStandard(sender, recipient, amount);
        }

        if (!takeFee) restoreAllFee();
    }

    function _transferStandard(address sender, address recipient, uint256 tAmount) private {
        (uint256 rAmount, uint256 rTransferAmount, uint256 rFee, uint256 tTransferAmount, uint256 tFee, uint256 tLiquidity) = _getValues(tAmount);
        _rOwned[sender] = _rOwned[sender] - rAmount;
        _rOwned[recipient] = _rOwned[recipient] + rTransferAmount;
        _takeLiquidity(tLiquidity);
        _reflectFee(rFee, tFee);
        emit Transfer(sender, recipient, tTransferAmount);
    }

    function _transferToExcluded(address sender, address recipient, uint256 tAmount) private {
        (uint256 rAmount, uint256 rTransferAmount, uint256 rFee, uint256 tTransferAmount, uint256 tFee, uint256 tLiquidity) = _getValues(tAmount);
        _rOwned[sender] = _rOwned[sender] - rAmount;
        _tOwned[recipient] = _tOwned[recipient] + tTransferAmount;
        _rOwned[recipient] = _rOwned[recipient] + rTransferAmount;
        _takeLiquidity(tLiquidity);
        _reflectFee(rFee, tFee);
        emit Transfer(sender, recipient, tTransferAmount);
    }

    function _transferFromExcluded(address sender, address recipient, uint256 tAmount) private {
        (uint256 rAmount, uint256 rTransferAmount, uint256 rFee, uint256 tTransferAmount, uint256 tFee, uint256 tLiquidity) = _getValues(tAmount);
        _tOwned[sender] = _tOwned[sender] - tAmount;
        _rOwned[sender] = _rOwned[sender] - rAmount;
        _rOwned[recipient] = _rOwned[recipient] + rTransferAmount;
        _takeLiquidity(tLiquidity);
        _reflectFee(rFee, tFee);
        emit Transfer(sender, recipient, tTransferAmount);
    }

    function _transferBothExcluded(address sender, address recipient, uint256 tAmount) private {
        (uint256 rAmount, uint256 rTransferAmount, uint256 rFee, uint256 tTransferAmount, uint256 tFee, uint256 tLiquidity) = _getValues(tAmount);
        _tOwned[sender] = _tOwned[sender] - tAmount;
        _rOwned[sender] = _rOwned[sender] - rAmount;
        _tOwned[recipient] = _tOwned[recipient] + tTransferAmount;
        _rOwned[recipient] = _rOwned[recipient] + rTransferAmount;
        _takeLiquidity(tLiquidity);
        _reflectFee(rFee, tFee);
        emit Transfer(sender, recipient, tTransferAmount);
    }

    function _reflectFee(uint256 rFee, uint256 tFee) private {
        _rTotal = _rTotal - rFee;
        _tFeeTotal = _tFeeTotal + tFee;
    }

    function _getValues(uint256 tAmount) private view returns (uint256, uint256, uint256, uint256, uint256, uint256) {
        (uint256 tTransferAmount, uint256 tFee, uint256 tLiquidity) = _getTValues(tAmount);
        (uint256 rAmount, uint256 rTransferAmount, uint256 rFee) = _getRValues(tAmount, tFee, tLiquidity, _getRate());
        return (rAmount, rTransferAmount, rFee, tTransferAmount, tFee, tLiquidity);
    }

    function _getTValues(uint256 tAmount) private view returns (uint256, uint256, uint256) {
        uint256 tFee = calculateReflectionFee(tAmount);
        uint256 tLiquidity = calculateLiquidityFee(tAmount);
        uint256 tTransferAmount = tAmount - tFee - tLiquidity;
        return (tTransferAmount, tFee, tLiquidity);
    }

    function _getRValues(uint256 tAmount, uint256 tFee, uint256 tLiquidity, uint256 currentRate) private pure returns (uint256, uint256, uint256) {
        uint256 rAmount = tAmount * currentRate;
        uint256 rFee = tFee * currentRate;
        uint256 rLiquidity = tLiquidity * currentRate;
        uint256 rTransferAmount = rAmount - rFee - rLiquidity;
        return (rAmount, rTransferAmount, rFee);
    }

    function _getRate() private view returns(uint256) {
        (uint256 rSupply, uint256 tSupply) = _getCurrentSupply();
        return rSupply / tSupply;
    }

    function _getCurrentSupply() private view returns(uint256, uint256) {
        uint256 rSupply = _rTotal;
        uint256 tSupply = _totalSupply;
        for (uint256 i = 0; i < _excluded.length; i++) {
            if (_rOwned[_excluded[i]] > rSupply || _tOwned[_excluded[i]] > tSupply) return (_rTotal, _totalSupply);
            rSupply = rSupply - _rOwned[_excluded[i]];
            tSupply = tSupply - _tOwned[_excluded[i]];
        }
        if (rSupply < _rTotal / _totalSupply) return (_rTotal, _totalSupply);
        return (rSupply, tSupply);
    }

    function _takeLiquidity(uint256 tLiquidity) private {
        uint256 currentRate = _getRate();
        uint256 rLiquidity = tLiquidity * currentRate;
        _rOwned[address(this)] = _rOwned[address(this)] + rLiquidity;
        if(_isExcludedFromReward[address(this)])
            _tOwned[address(this)] = _tOwned[address(this)] + tLiquidity;
    }

    function calculateReflectionFee(uint256 _amount) private view returns (uint256) {
        return _amount * reflectionFee / 10000;
    }

    function calculateLiquidityFee(uint256 _amount) private view returns (uint256) {
        return _amount * (marketingFee + liquidityFee + buybackBurnFee) / 10000;
    }

    function removeAllFee() private {
        if(reflectionFee == 0 && marketingFee == 0 && liquidityFee == 0 && buybackBurnFee == 0) return;

        _previousReflectionFee = reflectionFee;
        _previousMarketingFee = marketingFee;
        _previousLiquidityFee = liquidityFee;
        _previousBuybackBurnFee = buybackBurnFee;

        reflectionFee = 0;
        marketingFee = 0;
        liquidityFee = 0;
        buybackBurnFee = 0;
    }

    function restoreAllFee() private {
        reflectionFee = _previousReflectionFee;
        marketingFee = _previousMarketingFee;
        liquidityFee = _previousLiquidityFee;
        buybackBurnFee = _previousBuybackBurnFee;
    }

    function _approve(address owner, address spender, uint256 amount) private {
        require(owner != address(0), "ERC20: approve from the zero address");
        require(spender != address(0), "ERC20: approve to the zero address");

        _allowances[owner][spender] = amount;
        emit Approval(owner, spender, amount);
    }

    // Emergency functions
    function rescueETH() external onlyOwner {
        payable(owner()).sendValue(address(this).balance);
    }

    function rescueTokens(address tokenAddress) external onlyOwner {
        IERC20 token = IERC20(tokenAddress);
        token.transfer(owner(), token.balanceOf(address(this)));
    }

    receive() external payable {}
}
