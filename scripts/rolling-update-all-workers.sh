#!/bin/bash
# 批量Worker滚动更新脚本
# 用法: ./rolling-update-all-workers.sh [NEW_VERSION]

set -e

NEW_VERSION=${1:-"latest"}
ADMIN_API_URL=${ADMIN_API_URL:-"http://localhost:27200"}
WAIT_BETWEEN=${WAIT_BETWEEN:-30}

echo "🔄 Starting rolling update for all workers to version $NEW_VERSION"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 获取所有Worker列表
echo "📋 Fetching worker list..."
CLUSTER_STATUS=$(curl -s "$ADMIN_API_URL/admin/cluster/status")
WORKERS=$(echo "$CLUSTER_STATUS" | jq -r '.workers[].id')

if [ -z "$WORKERS" ]; then
  echo "❌ No workers found"
  exit 1
fi

WORKER_COUNT=$(echo "$WORKERS" | wc -l)
echo "  ✓ Found $WORKER_COUNT workers"
echo ""
echo "Workers to update:"
echo "$WORKERS" | sed 's/^/  - /'
echo ""

read -p "Continue with rolling update? (y/N) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  echo "❌ Cancelled by user"
  exit 1
fi

# 逐个更新Worker
CURRENT=1
FAILED_WORKERS=()

for WORKER in $WORKERS; do
  echo ""
  echo "═══════════════════════════════════════════"
  echo "Updating worker $CURRENT/$WORKER_COUNT: $WORKER"
  echo "═══════════════════════════════════════════"
  
  if ./scripts/rolling-update-worker.sh "$WORKER" "$NEW_VERSION"; then
    echo "  ✅ $WORKER updated successfully"
    
    if [ $CURRENT -lt $WORKER_COUNT ]; then
      echo "  ⏸  Waiting ${WAIT_BETWEEN}s before next worker..."
      sleep "$WAIT_BETWEEN"
    fi
  else
    echo "  ❌ Failed to update $WORKER"
    FAILED_WORKERS+=("$WORKER")
    
    read -p "  Continue with remaining workers? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      echo "❌ Rolling update stopped"
      break
    fi
  fi
  
  CURRENT=$((CURRENT + 1))
done

# 总结
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📊 Rolling Update Summary"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Total workers: $WORKER_COUNT"
echo "Successfully updated: $((WORKER_COUNT - ${#FAILED_WORKERS[@]}))"
echo "Failed: ${#FAILED_WORKERS[@]}"

if [ ${#FAILED_WORKERS[@]} -gt 0 ]; then
  echo ""
  echo "Failed workers:"
  for WORKER in "${FAILED_WORKERS[@]}"; do
    echo "  - $WORKER"
  done
  exit 1
else
  echo ""
  echo "✅ All workers updated successfully"
fi
