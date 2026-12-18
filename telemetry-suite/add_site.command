#!/bin/zsh
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")" || exit 1
clear
python3 monitor.py --setup
echo ""
echo "Done. Press any key to close."
read -k 1 -s
