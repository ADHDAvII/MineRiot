#!/bin/zsh
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")" || exit 1
clear
echo "=== Website Login Helper (Zero Coding) ==="
echo -n "Website URL paste karein jisme login save karna hai (e.g. https://whattomine.com/users/sign_in): "
read -r TARGET_URL
if [ -z "$TARGET_URL" ]; then
  echo "URL khali tha. Cancelled."
else
  node browser_worker.mjs --login "$TARGET_URL"
fi
echo ""
echo "Press any key to close."
read -k 1 -s
