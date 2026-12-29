#!/bin/bash
# Fresh private database, three test builds that point to it, and the whole walk through all of them
bash tools/test-db.sh 2>&1 | tail -1; P=()
for x in "test dist-test 4173" "admin-test dist-admin-test 4174" "web-test dist-web-test 4175"; do set -- $x
  npx vite build --mode $1 --outDir $2 --emptyOutDir 2>&1 | grep -E "error|built" || exit 1
  python3 -m http.server $3 --bind 127.0.0.1 --directory $2 >/tmp/preview-$3.log 2>&1 & P+=($!)
done
for p in 4173 4174 4175; do for i in $(seq 40); do curl -s -o /dev/null --noproxy 127.0.0.1 http://127.0.0.1:$p/ && break; sleep .5; done; done; mkdir -p shots; rm -f shots/*.png; TEST_PIN=${TEST_PIN:-482915} python3 tests/ui.e2e.py 11 2>&1 | tail -${LINES_OUT:-16}; kill "${P[@]}" 2>/dev/null; true
