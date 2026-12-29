#!/usr/bin/env bash
# Build as the rjif user without loading production credentials or connecting to production.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if(a<20||(a===20&&b<9)) throw new Error("Node 20.9 or newer is required")'
npm ci --include=dev
npm run lint
env -i PATH="$PATH" HOME="$HOME" NODE_ENV=test SESSION_SECRET=release-test-only-not-for-production DB_HOST=127.0.0.1 DB_PORT=3306 DB_NAME=rjif_test DB_USER=test DB_PASSWORD=not-used npm test
npm run build
node --input-type=module -e 'import sharp from "sharp"; const b=await sharp({create:{width:8,height:8,channels:3,background:"#c91622"}}).jpeg().toBuffer(); if(!b.length) throw new Error("Native photo processing failed"); console.log("Native photo processing passed")'
npm prune --omit=dev --package-lock=false
npm audit --omit=dev
