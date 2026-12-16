"""M0 vendor check: rent and end a Texel GPU through the API. Source: https://texel.run/docs.

The docs do not name the response fields, so every response is printed as received.
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

BASE_URL = "https://texel.run/api/v1"


def build_request(command, argument, key):
    method, path, body = {
        "gpus": ("GET", "/gpus", None),
        "credits": ("GET", "/credits", None),
        "list": ("GET", "/instances", None),
        "receipts": ("GET", "/receipts", None),
        "show": ("GET", f"/instances/{argument}", None),
        "stop": ("POST", f"/instances/{argument}/terminate", None),
        # The documented body is from the x402 flow. With a key, the saved SSH keys are used.
        "rent": ("POST", "/instances", {"gpu": argument}),
    }[command]
    headers = {"Accept": "application/json", "User-Agent": "m0-vendor-check"}
    if command != "gpus":
        if not key:
            raise SystemExit("TEXEL_KEY is not set")
        headers["Authorization"] = f"Bearer {key}"
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    return urllib.request.Request(BASE_URL + path, data=data, headers=headers, method=method)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command", choices=["gpus", "credits", "rent", "list", "show", "stop", "receipts"]
    )
    parser.add_argument(
        "argument", nargs="?", help="GPU id for rent, instance id for show and stop"
    )
    args = parser.parse_args()
    if args.command in ("rent", "show", "stop") and not args.argument:
        parser.error(f"{args.command} needs an argument")

    request = build_request(args.command, args.argument, os.environ.get("TEXEL_KEY"))
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            status, text = response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        status, text = error.code, error.read().decode(errors="replace")
    except OSError as error:
        # A rent that timed out may still have started.
        raise SystemExit(f"request failed: {error}. Check My instances on texel.run.")
    print(f"HTTP {status}")
    print(text)
    sys.exit(0 if status < 400 else 1)


if __name__ == "__main__":
    main()
