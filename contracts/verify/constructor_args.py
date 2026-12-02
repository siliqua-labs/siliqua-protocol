"""ABI-encoded constructor arguments for manual source verification. Reads only.

    python verify/constructor_args.py deploy broadcast/DeployMainnet.s.sol/4663/run-latest.json
    python verify/constructor_args.py market <market address> <rpc url>

Run from contracts/ after `forge build` on the deployed source.
"""

import json
import subprocess
import sys
from pathlib import Path

# RangeMarket.Params, in declaration order; each name is also a public immutable getter.
MARKET_PARAMS = (
    ("oracle", "address"),
    ("token", "address"),
    ("feeRouter", "address"),
    ("pauseSource", "address"),
    ("indexId", "bytes32"),
    ("threshold", "uint256"),
    ("closeTime", "uint64"),
    ("twapFrom", "uint64"),
    ("twapTo", "uint64"),
    ("slotPeriod", "uint32"),
    ("maxStaleTime", "uint32"),
    ("feeBps", "uint16"),
    ("betCap", "uint256"),
)


def creation_code(name: str) -> str:
    artifact = json.loads(Path(f"out/{name}.sol/{name}.json").read_text(encoding="utf-8"))
    return artifact["bytecode"]["object"].lower()


def cast(*args: str) -> str:
    return subprocess.run(
        ["cast", *args], check=True, capture_output=True, text=True
    ).stdout.strip()


def deploy(broadcast: str) -> None:
    run = json.loads(Path(broadcast).read_text(encoding="utf-8"))
    creations = [tx for tx in run["transactions"] if tx["transactionType"] == "CREATE"]
    if not creations:
        raise SystemExit(f"no contract creation in {broadcast}")
    for tx in creations:
        name, data = tx["contractName"], tx["transaction"]["input"].lower()
        code = creation_code(name)
        if not data.startswith(code):
            raise SystemExit(f"{name}: the local build differs from the deployed code")
        print(f"{name} {tx['contractAddress']}\n{data[len(code) :] or '(none)'}\n")


def market(address: str, rpc: str) -> None:
    values = [
        # cast appends a readable form to large numbers: "533333 [5.333e5]".
        cast("call", address, f"{name}()({kind})", "--rpc-url", rpc).split()[0]
        for name, kind in MARKET_PARAMS
    ]
    types = ",".join(kind for _, kind in MARKET_PARAMS)
    args = cast("abi-encode", f"f(({types}))", f"({','.join(values)})").removeprefix("0x")
    # Simulating the creation must give the code the market has; otherwise the arguments or the
    # local build are wrong.
    simulated = cast("call", "--rpc-url", rpc, "--create", creation_code("RangeMarket") + args)
    if simulated.lower() != cast("code", address, "--rpc-url", rpc).lower():
        raise SystemExit("the rebuilt creation does not produce the code at this address")
    print(f"RangeMarket {address}\n{args}")


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["deploy", broadcast]:
            deploy(broadcast)
        case ["market", address, rpc]:
            market(address, rpc)
        case _:
            raise SystemExit(__doc__)
