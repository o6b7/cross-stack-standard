#!/usr/bin/env bash
# Runs the eval cases in evals/cases/ against a copy of the plugin, with a no-plugin baseline arm.
#
# Each run is a real Claude Code session on the maintainer's own sign-in: on a claude.ai plan it
# uses the plan's usage, with an API key it is billed. Never run it from CI or from a repository
# script. Extra arguments go to `claude plugin eval` (for example --runs 1 --model sonnet).
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
out="${EVAL_OUTPUT_DIR:-$repo/evals/results/$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$out"

# The cases live beside the plugin, not in it, so they never ship to users; the eval tool reads
# them from <plugin>/evals/, so a copy gets both.
cp -R "$repo/plugins/cross-stack-standard" "$work/plugin"
cp -R "$repo/evals/cases" "$work/plugin/evals"

claude plugin eval "$work/plugin" \
  --trust-plugin \
  --scaffold \
  --allow-tools Write Edit \
  --no-publish \
  --max-cost-usd "${EVAL_MAX_COST_USD:-10}" \
  --output-dir "$out" \
  --report "$out/report.html" \
  "$@"
