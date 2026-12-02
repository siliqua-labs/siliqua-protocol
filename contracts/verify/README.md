# Manual source verification

One standard JSON input file per contract. All use Solidity 0.8.28 (`v0.8.28+commit.7893614a`); EVM version, optimizer and bytecode hash are inside each file. Regenerate with `sh verify/generate.sh` after any change under `src/`, `lib/` or `foundry.toml`.

## On the explorer

Open the contract address, choose "Verify and publish", method "Solidity (Standard JSON Input)", and fill in:

| File | Contract name |
| --- | --- |
| `OracleRegistry.json` | `src/OracleRegistry.sol:OracleRegistry` |
| `SiliquaOracle.json` | `src/SiliquaOracle.sol:SiliquaOracle` |
| `FeeRouter.json` | `src/FeeRouter.sol:FeeRouter` |
| `MarketFactory.json` | `src/MarketFactory.sol:MarketFactory` |
| `RangeMarket.json` | `src/RangeMarket.sol:RangeMarket` |
| `TimelockController.json` | `lib/openzeppelin-contracts/contracts/governance/TimelockController.sol:TimelockController` |

License: the Siliqua sources are marked `UNLICENSED` ("No License"). `TimelockController` is MIT.

## Constructor arguments

Run from `contracts/` after `forge build` on the deployed source. The output is hex without `0x`.

The contracts the deploy script created:

```
python verify/constructor_args.py deploy broadcast/DeployMainnet.s.sol/4663/run-latest.json
```

A market (created by the factory, so it is not in the broadcast file):

```
python verify/constructor_args.py market <market address> <rpc url>
```

Both stop with an error if the local build is not what is deployed.

## If the explorer fails

Blockscout timed out on the contracts with immutable values during the testnet deploy. Sourcify accepted them (`contracts/announcement.md`).
