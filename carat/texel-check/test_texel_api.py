import json

from texel_api import build_request

rent = build_request("rent", "rtx-4090", "txk_test")
assert (rent.method, rent.full_url) == ("POST", "https://texel.run/api/v1/instances")
assert json.loads(rent.data) == {"gpu": "rtx-4090"}
assert rent.get_header("Authorization") == "Bearer txk_test"

stop = build_request("stop", "abc", "txk_test")
assert (stop.method, stop.full_url) == ("POST", "https://texel.run/api/v1/instances/abc/terminate")

assert build_request("gpus", None, "txk_test").get_header("Authorization") is None
try:
    build_request("rent", "rtx-4090", None)
    raise AssertionError("a missing key must stop the command")
except SystemExit:
    pass
print("ok")
