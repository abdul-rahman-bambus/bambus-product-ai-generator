#!/usr/bin/env bash
set -euo pipefail
branch=$(git branch --show-current)
changes=$(git status --porcelain)
if [[ "$branch" == main && -z "$changes" ]]; then
  git pull --ff-only origin main
else
  echo "Skipping automatic pull to preserve local edits or branch. Running the current checkout."
fi
if [[ ! -x node_modules/.bin/vite ]] || ! cmp -s package-lock.json node_modules/.bambus-lock; then
  npm ci
  cp package-lock.json node_modules/.bambus-lock
fi
npm run build
exec npm start -- --local
