#!/bin/bash
cd "$(dirname "$0")"
rm -f /tmp/debug.log data.db data.db-shm data.db-wal /tmp/launch.log

PORT=4001 node src/index.js > /tmp/launch.log 2>&1 &
PID=$!
echo "started pid=$PID" >> /tmp/launch.log

sleep 3
echo "" >> /tmp/launch.log
echo "=== curl /api/meta/categories ===" >> /tmp/launch.log
curl -s http://localhost:4001/api/meta/categories >> /tmp/launch.log 2>&1
echo "" >> /tmp/launch.log

echo "" >> /tmp/launch.log
echo "=== curl /api/users ===" >> /tmp/launch.log
curl -s http://localhost:4001/api/users >> /tmp/launch.log 2>&1
echo "" >> /tmp/launch.log

echo "" >> /tmp/launch.log
echo "=== curl /api/stats/overview ===" >> /tmp/launch.log
curl -s http://localhost:4001/api/stats/overview >> /tmp/launch.log 2>&1
echo "" >> /tmp/launch.log

echo "" >> /tmp/launch.log
echo "=== pid alive ===" >> /tmp/launch.log
kill -0 $PID 2>&1 && echo "ALIVE" || echo "DEAD" >> /tmp/launch.log

wait $PID
exit 0
