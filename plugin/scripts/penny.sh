#!/usr/bin/env bash
# Runs Penny for the plugin: the installed `penny` command if there is one,
# otherwise the published npm package through npx (Node.js 20+ required).
#
# PENNY_HOOK=1 marks a hook call. Hooks must never block Claude Code, so they
# exit 0 on any failure, and the budget guard skips itself entirely (no Node
# start-up on every tool call) unless a budget is actually set.

if [ "$PENNY_HOOK" = "1" ]; then
  if [ "$1 $2" = "cc guard" ] && [ -z "$PENNY_CC_BUDGET" ] && ! grep -qs '"claudeCodeBudgetUsd"' "$HOME/.penny/config.json"; then
    exit 0
  fi
  if command -v penny >/dev/null 2>&1; then penny "$@" || exit 0; exit 0; fi
  command -v npx >/dev/null 2>&1 || exit 0
  npx -y penny-code@0 "$@" 2>/dev/null || exit 0
  exit 0
fi

if command -v penny >/dev/null 2>&1; then exec penny "$@"; fi
if command -v npx >/dev/null 2>&1; then exec npx -y penny-code@0 "$@"; fi
echo "Penny needs Node.js 20 or newer (https://nodejs.org). Then run: npm install -g penny-code" >&2
exit 1
