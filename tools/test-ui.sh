#!/bin/bash
# Fresh private database, a build that points to it, and the whole walk through the app
bash tools/test-db.sh | tail -1 && npx vite build --mode test --outDir dist-test 2>&1 | grep -E "error|built" || exit 1
npx vite preview --outDir dist-test --port 4173 >/tmp/preview.log 2>&1 & P=$!
sleep 2; mkdir -p shots; rm -f shots/*.png; TEST_PIN=${TEST_PIN:-482915} python3 tests/ui.e2e.py 11 2>&1 | tail -${LINES_OUT:-16}; kill $P
