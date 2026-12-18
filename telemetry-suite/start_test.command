#!/bin/zsh
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")" || exit 1
clear
echo "Starting Website Monitor (Browser Reload Mode | Ctrl+C to stop)..."
python3 monitor.py
echo ""
echo "Monitor stopped. Press any key to close."
read -k 1 -s
