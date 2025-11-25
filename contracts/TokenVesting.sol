// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title TokenVesting
 * @dev Token vesting contract with linear release over time
 * Tokens are locked for a cliff period, then released linearly over the vesting duration
 */
contract TokenVesting is Ownable {
    using SafeERC20 for IERC20;

    struct VestingSchedule {
        bool initialized;
        address beneficiary;
        uint256 cliff;
        uint256 start;
        uint256 duration;
        uint256 slicePeriodSeconds;
        bool revocable;
        uint256 amountTotal;
        uint256 released;
        bool revoked;
    }

    IERC20 private immutable _token;

    mapping(bytes32 => VestingSchedule) private vestingSchedules;
    uint256 private vestingSchedulesTotalAmount;
    mapping(address => uint256) private holdersVestingCount;
    bytes32[] private vestingSchedulesIds;

    event VestingScheduleCreated(
        bytes32 indexed vestingScheduleId,
        address indexed beneficiary,
        uint256 cliff,
        uint256 start,
        uint256 duration,
        uint256 amount
    );
    event Released(bytes32 indexed vestingScheduleId, uint256 amount);
    event Revoked(bytes32 indexed vestingScheduleId);

    modifier onlyIfVestingScheduleExists(bytes32 vestingScheduleId) {
        require(vestingSchedules[vestingScheduleId].initialized, "Vesting schedule does not exist");
        _;
    }

    modifier onlyIfVestingScheduleNotRevoked(bytes32 vestingScheduleId) {
        require(!vestingSchedules[vestingScheduleId].revoked, "Vesting schedule has been revoked");
        _;
    }

    constructor(address token_) Ownable(msg.sender) {
        require(token_ != address(0), "Token address cannot be zero");
        _token = IERC20(token_);
    }

    /**
     * @notice Creates a new vesting schedule for a beneficiary
     * @param beneficiary address of the beneficiary
     * @param start start time of the vesting period
     * @param cliff duration in seconds of the cliff (tokens locked period)
     * @param duration duration in seconds of the vesting period
     * @param slicePeriodSeconds duration of a slice period for the vesting in seconds
     * @param revocable whether the vesting is revocable or not
     * @param amount total amount of tokens to be released at the end of the vesting
     */
    function createVestingSchedule(
        address beneficiary,
        uint256 start,
        uint256 cliff,
        uint256 duration,
        uint256 slicePeriodSeconds,
        bool revocable,
        uint256 amount
    ) external onlyOwner {
        require(beneficiary != address(0), "Beneficiary cannot be zero address");
        require(duration > 0, "Duration must be > 0");
        require(amount > 0, "Amount must be > 0");
        require(slicePeriodSeconds >= 1, "Slice period must be >= 1");
        require(duration >= cliff, "Duration must be >= cliff");
        require(getWithdrawableAmount() >= amount, "Insufficient tokens available");

        bytes32 vestingScheduleId = computeNextVestingScheduleIdForHolder(beneficiary);
        uint256 currentVestingAmount = vestingSchedulesTotalAmount;

        vestingSchedules[vestingScheduleId] = VestingSchedule({
            initialized: true,
            beneficiary: beneficiary,
            cliff: cliff,
            start: start,
            duration: duration,
            slicePeriodSeconds: slicePeriodSeconds,
            revocable: revocable,
            amountTotal: amount,
            released: 0,
            revoked: false
        });

        vestingSchedulesTotalAmount = currentVestingAmount + amount;
        vestingSchedulesIds.push(vestingScheduleId);
        holdersVestingCount[beneficiary]++;

        emit VestingScheduleCreated(
            vestingScheduleId,
            beneficiary,
            cliff,
            start,
            duration,
            amount
        );
    }

    /**
     * @notice Revokes the vesting schedule for given identifier
     * @param vestingScheduleId the vesting schedule identifier
     */
    function revoke(bytes32 vestingScheduleId)
        external
        onlyOwner
        onlyIfVestingScheduleExists(vestingScheduleId)
        onlyIfVestingScheduleNotRevoked(vestingScheduleId)
    {
        VestingSchedule storage vestingSchedule = vestingSchedules[vestingScheduleId];
        require(vestingSchedule.revocable, "Vesting is not revocable");

        uint256 vestedAmount = _computeReleasableAmount(vestingSchedule);
        if (vestedAmount > 0) {
            release(vestingScheduleId, vestedAmount);
        }

        uint256 unreleased = vestingSchedule.amountTotal - vestingSchedule.released;
        vestingSchedulesTotalAmount = vestingSchedulesTotalAmount - unreleased;
        vestingSchedule.revoked = true;

        emit Revoked(vestingScheduleId);
    }

    /**
     * @notice Release vested amount of tokens
     * @param vestingScheduleId the vesting schedule identifier
     * @param amount the amount to release
     */
    function release(bytes32 vestingScheduleId, uint256 amount)
        public
        onlyIfVestingScheduleExists(vestingScheduleId)
        onlyIfVestingScheduleNotRevoked(vestingScheduleId)
    {
        VestingSchedule storage vestingSchedule = vestingSchedules[vestingScheduleId];
        bool isBeneficiary = msg.sender == vestingSchedule.beneficiary;
        bool isOwner = msg.sender == owner();
        require(isBeneficiary || isOwner, "Only beneficiary or owner can release");

        uint256 vestedAmount = _computeReleasableAmount(vestingSchedule);
        require(vestedAmount >= amount, "Cannot release more than vested amount");

        vestingSchedule.released = vestingSchedule.released + amount;
        vestingSchedulesTotalAmount = vestingSchedulesTotalAmount - amount;
        _token.safeTransfer(vestingSchedule.beneficiary, amount);

        emit Released(vestingScheduleId, amount);
    }

    /**
     * @notice Returns the number of vesting schedules managed by this contract
     * @return the number of vesting schedules
     */
    function getVestingSchedulesCount() external view returns (uint256) {
        return vestingSchedulesIds.length;
    }

    /**
     * @notice Returns the vesting schedule id at the given index
     * @param index the index
     * @return the vesting schedule id
     */
    function getVestingIdAtIndex(uint256 index) external view returns (bytes32) {
        require(index < vestingSchedulesIds.length, "Index out of bounds");
        return vestingSchedulesIds[index];
    }

    /**
     * @notice Returns the vesting schedule information for a given identifier
     * @param vestingScheduleId the vesting schedule identifier
     * @return the vesting schedule structure information
     */
    function getVestingSchedule(bytes32 vestingScheduleId)
        external
        view
        returns (VestingSchedule memory)
    {
        return vestingSchedules[vestingScheduleId];
    }

    /**
     * @notice Returns the number of vesting schedules associated to a beneficiary
     * @param beneficiary the address of the beneficiary
     * @return the number of vesting schedules
     */
    function getVestingSchedulesCountByBeneficiary(address beneficiary)
        external
        view
        returns (uint256)
    {
        return holdersVestingCount[beneficiary];
    }

    /**
     * @notice Returns the vesting schedule id for an address and an index
     * @param holder the address of the holder
     * @param index the index
     * @return the vesting schedule id
     */
    function getVestingScheduleIdForAddressAndIndex(address holder, uint256 index)
        external
        pure
        returns (bytes32)
    {
        return computeVestingScheduleIdForAddressAndIndex(holder, index);
    }

    /**
     * @notice Returns the amount of tokens that can be withdrawn by the owner
     * @return the amount of tokens
     */
    function getWithdrawableAmount() public view returns (uint256) {
        return _token.balanceOf(address(this)) - vestingSchedulesTotalAmount;
    }

    /**
     * @notice Computes the vested amount of tokens for the given vesting schedule
     * @param vestingScheduleId the vesting schedule identifier
     * @return the vested amount
     */
    function computeReleasableAmount(bytes32 vestingScheduleId)
        external
        view
        onlyIfVestingScheduleExists(vestingScheduleId)
        onlyIfVestingScheduleNotRevoked(vestingScheduleId)
        returns (uint256)
    {
        VestingSchedule storage vestingSchedule = vestingSchedules[vestingScheduleId];
        return _computeReleasableAmount(vestingSchedule);
    }

    /**
     * @notice Computes the next vesting schedule identifier for a given holder address
     * @param holder the address of the holder
     * @return the vesting schedule identifier
     */
    function computeNextVestingScheduleIdForHolder(address holder)
        public
        view
        returns (bytes32)
    {
        return computeVestingScheduleIdForAddressAndIndex(holder, holdersVestingCount[holder]);
    }

    /**
     * @notice Computes the vesting schedule identifier for an address and an index
     * @param holder the address of the holder
     * @param index the index
     * @return the vesting schedule identifier
     */
    function computeVestingScheduleIdForAddressAndIndex(address holder, uint256 index)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encodePacked(holder, index));
    }

    /**
     * @dev Computes the releasable amount of tokens for a vesting schedule
     * @param vestingSchedule the vesting schedule
     * @return the amount of releasable tokens
     */
    function _computeReleasableAmount(VestingSchedule memory vestingSchedule)
        internal
        view
        returns (uint256)
    {
        uint256 currentTime = block.timestamp;
        if (currentTime < vestingSchedule.start + vestingSchedule.cliff) {
            return 0;
        } else if (currentTime >= vestingSchedule.start + vestingSchedule.duration) {
            return vestingSchedule.amountTotal - vestingSchedule.released;
        } else {
            uint256 timeFromStart = currentTime - vestingSchedule.start;
            uint256 secondsPerSlice = vestingSchedule.slicePeriodSeconds;
            uint256 vestedSlicePeriods = timeFromStart / secondsPerSlice;
            uint256 vestedSeconds = vestedSlicePeriods * secondsPerSlice;
            uint256 vestedAmount = (vestingSchedule.amountTotal * vestedSeconds) / vestingSchedule.duration;
            return vestedAmount - vestingSchedule.released;
        }
    }

    /**
     * @notice Withdraw excess tokens
     * @param amount the amount to withdraw
     */
    function withdraw(uint256 amount) external onlyOwner {
        require(getWithdrawableAmount() >= amount, "Not enough withdrawable funds");
        _token.safeTransfer(owner(), amount);
    }

    /**
     * @notice Get the token address
     * @return the token address
     */
    function getToken() external view returns (address) {
        return address(_token);
    }
}
