#!/usr/bin/env bash
set -euo pipefail
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_dir"
maven_command="${MAVEN_BIN:-mvn}"
"$maven_command" -Pquality verify
node --test src/test/js/*.test.mjs
node scripts/publication-check.cjs
exec bash "$repo_dir/scripts/scenario-qc.sh" "$@"
