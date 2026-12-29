#!/bin/bash
# All rules of the database, on a fresh private copy
bash tools/test-db.sh 2>&1 | grep -v NOTICE | tail -3
SB_KEY=$(grep SUPABASE_KEY .env.test | cut -d= -f2) TEST_PIN=${TEST_PIN:-482915} node tests/api.test.mjs TESTADMIN1 2>&1 | tail -${1:-6}
