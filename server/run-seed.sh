#!/bin/bash
set -e
cd "$(dirname "$0")"
rm -f data.db data.db-shm data.db-wal
node src/seed.js > /tmp/seed.log 2>&1
echo "--- seed log ---"
cat /tmp/seed.log
echo "--- counts ---"
node -e "
const db = require('./src/db.js');
console.log('users:', db.prepare('SELECT COUNT(*) c FROM users').get().c);
console.log('resources:', db.prepare('SELECT COUNT(*) c FROM resources').get().c);
console.log('slots:', db.prepare('SELECT COUNT(*) c FROM time_slots').get().c);
console.log('bookings:', db.prepare('SELECT COUNT(*) c FROM bookings').get().c);
console.log('waitlist:', db.prepare('SELECT COUNT(*) c FROM waitlist').get().c);
console.log('credit_logs:', db.prepare('SELECT COUNT(*) c FROM credit_logs').get().c);
" 2>&1
