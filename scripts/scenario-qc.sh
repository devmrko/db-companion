#!/usr/bin/env bash
set -euo pipefail
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
qc_command="${SCENARIO_QC_BIN:-scenario-qc}"
if ! command -v "$qc_command" >/dev/null 2>&1 && [[ ! -x "$qc_command" ]]; then
  echo '공통 scenario-qc 실행기를 찾을 수 없습니다. 설치하거나 SCENARIO_QC_BIN에 실행 파일을 지정하세요.' >&2
  exit 3
fi
output_dir="${QC_OUTPUT_DIR:-$repo_dir/.run/qc/$(date -u +%Y%m%dT%H%M%SZ)-$$}"
exec "$qc_command" cycle "$repo_dir/qc/project.json" --output "$output_dir" "$@"
