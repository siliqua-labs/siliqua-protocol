#!/bin/sh
# Writes the standard JSON input of every contract for manual source verification. Run again after
# any change under src/, lib/ or foundry.toml. Sends nothing; the address is a placeholder that
# does not appear in the output.
set -eu
cd "$(dirname "$0")/.."

for target in \
  src/OracleRegistry.sol:OracleRegistry \
  src/SiliquaOracle.sol:SiliquaOracle \
  src/FeeRouter.sol:FeeRouter \
  src/MarketFactory.sol:MarketFactory \
  src/RangeMarket.sol:RangeMarket \
  lib/openzeppelin-contracts/contracts/governance/TimelockController.sol:TimelockController; do
  forge verify-contract --chain 4663 --show-standard-json-input \
    0x0000000000000000000000000000000000000001 "$target" >"verify/${target##*:}.json"
  echo "verify/${target##*:}.json"
done
