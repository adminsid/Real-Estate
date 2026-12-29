#!/bin/zsh
# Run from Finder or Terminal on the project Mac. Authentication stays with Wrangler.
set -eu
cd -- "${0:A:h:h}"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    set +u
    source "$NVM_DIR/nvm.sh" --no-use
    nvm use 22 --silent
    set -u
  fi
fi
if ! command -v npm >/dev/null; then
  echo "Open Terminal with Node.js 22 or later and run npm run deploy:workspace from the project folder."
  exit 1
fi
echo "Prime America Workspace · Production"
echo "This launches the full release, including CRM access, Network Companies and the deal board."
echo "Cloudflare sign-in and the release checks run before any production change."
npm run deploy:workspace
