#!/bin/bash
#
# Salis Platform - Port Cleanup Utility
#
# Aggressively kills processes on service ports before startup.
# Run this when services fail to start due to "port already in use" errors.
#
# Usage: ./scripts/kill-ports.sh
#

# Service ports used by the platform
PORTS=(3000 3001 3002 3003 3004 3005 3006 3010 3011 3020)

echo ""
echo "🧹 Salis Platform - Port Cleanup"
echo "================================="
echo ""

KILLED=0

for PORT in "${PORTS[@]}"; do
  # Find process IDs listening on this port
  PIDS=$(lsof -ti:$PORT 2>/dev/null || true)

  if [ -n "$PIDS" ]; then
    for PID in $PIDS; do
      # Get process name for logging
      PROC_NAME=$(ps -p $PID -o comm= 2>/dev/null || echo "unknown")
      echo "  Killing $PROC_NAME (PID $PID) on port $PORT"
      kill -9 $PID 2>/dev/null || true
      KILLED=$((KILLED + 1))
    done
  fi
done

echo ""
if [ $KILLED -gt 0 ]; then
  echo "✅ Killed $KILLED process(es)"
else
  echo "✅ All ports already free"
fi

# Also kill any orphaned nest/next processes
echo ""
echo "🔍 Checking for orphaned Node processes..."

ORPHANS=$(pgrep -f 'nest start|next dev' 2>/dev/null || true)
if [ -n "$ORPHANS" ]; then
  echo "  Found orphaned processes: $ORPHANS"
  pkill -9 -f 'nest start|next dev' 2>/dev/null || true
  echo "  ✅ Orphaned processes killed"
else
  echo "  ✅ No orphaned processes"
fi

echo ""
echo "🎉 Port cleanup complete. Ready to start services."
echo ""
