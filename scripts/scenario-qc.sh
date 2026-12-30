#!/usr/bin/env bash
set -euo pipefail
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
qc_command="${SCENARIO_QC_BIN:-scenario-qc}"
if ! command -v "$qc_command" >/dev/null 2>&1 && [[ ! -x "$qc_command" ]]; then
  echo '공통 scenario-qc 실행기를 찾을 수 없습니다. 설치하거나 SCENARIO_QC_BIN에 실행 파일을 지정하세요.' >&2
  exit 3
fi
output_dir="${QC_OUTPUT_DIR:-$repo_dir/.run/qc/$(date -u +%Y%m%dT%H%M%SZ)-$$}"
case "${QC_IMPROVEMENTS:-0}" in
  0) ;;
  1)
    # Use the installed CLI's Python environment. An override supports packaged launchers.
    qc_python="${SCENARIO_QC_PYTHON:-$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).resolve().with_name("python"))' "$(command -v "$qc_command")")}"
    "$qc_python" -B "$repo_dir/scripts/scenario/qc-contract-check.py" "${QC_CONTRACT_BASE:-HEAD}"
    export QC_FIXTURE_DIAGNOSTICS_DIR="$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).resolve() / "fixture-diagnostics")' "$output_dir")"
    ;;
  *) echo 'QC_IMPROVEMENTS must be 0 or 1.' >&2; exit 2 ;;
esac
exec "$qc_command" cycle "$repo_dir/qc/project.json" --output "$output_dir" "$@"
