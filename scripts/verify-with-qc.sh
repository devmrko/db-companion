#!/usr/bin/env bash
set -euo pipefail
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_dir"
maven_command="${MAVEN_BIN:-mvn}"
if [[ ! -d frontend/node_modules/elkjs ]]; then
  echo 'Frontend test dependencies are missing. Run npm --prefix frontend ci --ignore-scripts first.' >&2
  exit 1
fi
"$maven_command" -Pquality verify
node --test src/test/js/*.test.mjs demos/semantic-query-agent/*.test.mjs
npm --prefix frontend test
python3 -B -m unittest discover -s src/test/python
node scripts/publication-check.cjs
exec bash "$repo_dir/scripts/scenario-qc.sh" "$@"
