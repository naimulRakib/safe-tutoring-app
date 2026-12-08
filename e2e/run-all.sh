#!/usr/bin/env bash
# Runs every browser test suite one after another and prints a summary.
#   E2E_BASE=https://scholar-grid.vercel.app bash e2e/run-all.sh
set -u
cd "$(dirname "$0")/.."
fail=0
for t in crawl portal buttons map phases agreements notifications-fees trust-safety signup password mobile lang security a11y; do
  echo; echo "=================== $t ==================="
  if node --env-file=.env.local "e2e/$t.mjs"; then echo "[$t] PASSED"; else echo "[$t] FAILED"; fail=1; fi
done
echo; echo "=================== summary ==================="
[ $fail = 0 ] && echo "ALL SUITES PASSED" || echo "SOME SUITES FAILED (see above)"
exit $fail
