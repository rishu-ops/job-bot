#!/usr/bin/env bash
# Wrapper used by cron. Passes any flags through to main.py and logs output.
cd "$(dirname "$0")" || exit 1
mkdir -p logs
.venv/bin/python main.py "$@" 2>&1 | tee -a logs/bot.log
