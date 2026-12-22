#!/usr/bin/env bash
# รัน migration ทั้งหมด + rules_test.sql บน Postgres เปล่า (ว่างจริงเท่านั้น ห้ามชี้ไปฐานข้อมูลจริง)
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE=postgres bash supabase/tests/run_rules.sh
set -euo pipefail
cd "$(dirname "$0")/.."
q() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

if [ "$(q -At -c "select count(*) from pg_namespace where nspname in ('auth', 'storage')")" != 0 ]; then
  echo "ฐานข้อมูลนี้ไม่ว่าง (มี schema auth/storage) หยุดเพื่อความปลอดภัย" >&2; exit 1
fi
q -f tests/ci_stub.sql
err="$(mktemp)"
for f in migrations/*.sql; do
  # pg_cron / pg_net ไม่มีใน Postgres เปล่า ใช้ของแทนใน ci_stub.sql
  sed -E 's/^create extension if not exists (pg_cron|pg_net)\b.*;//I' "$f" | q -1 -f - >/dev/null 2>"$err" \
    || { echo "migration ล้ม: $f" >&2; cat "$err" >&2; exit 1; }
done

# เทสต์จบด้วย error ROLLBACK-TEST-RESULT โดยตั้งใจ
out="$(psql -X -q -f tests/rules_test.sql 2>&1 || true)"
echo "$out"
if ! grep -q 'ROLLBACK-TEST-RESULT' <<<"$out"; then echo "เทสต์หยุดกลางทาง" >&2; exit 1; fi
if grep -q 'FAIL' <<<"$out"; then echo "มีกติกาที่ไม่ผ่าน (บรรทัด FAIL)" >&2; exit 1; fi

# บรรทัดที่บอกค่า "(ต้องเป็น ...)" ไม่มีคำว่า FAIL จึงเทียบกับผลที่ตรวจแล้ว · ตั้งใจเปลี่ยนกติกา: UPDATE_EXPECTED=1 แล้วตรวจ diff
got="$(grep -E '^\[' <<<"$out" | grep -v '✓' | sed -E 's/(รหัส HS)[0-9A-Z]+/\1…/')"
if [ "${UPDATE_EXPECTED:-}" = 1 ]; then printf '%s\n' "$got" > tests/rules_expected.txt; fi
if ! diff -u tests/rules_expected.txt <(printf '%s\n' "$got"); then echo "ค่าไม่ตรงกับ rules_expected.txt" >&2; exit 1; fi
echo "กติกาฐานข้อมูลผ่านครบ"
