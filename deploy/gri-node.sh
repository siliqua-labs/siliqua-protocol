#!/bin/bash
# Migrates the partner database, then runs the four processes of a GRI Node side by side. If one
# stops, stop all and exit non-zero so the platform restarts the container: a half-running node
# would sign nothing and nobody would notice.
set -eu

# The node reads its own engine, on loopback; only BOARD_URL leaves the container for our board.
export INPUT_URL="${INPUT_URL:-http://127.0.0.1:${INPUT_PORT:-8081}}"

python -m index_engine.migrate

python -m price_collectors &
python -m index_engine &
python -m index_engine.serve &
python -m oracle_node &

# set -e is off for the supervisor so the exit status can be reported.
set +e
wait -n
status=$?
echo "a process exited with status ${status}; stopping the others" >&2
kill 0 2>/dev/null
exit 1
