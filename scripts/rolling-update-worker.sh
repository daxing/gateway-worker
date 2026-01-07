#!/bin/bash
# 单个Worker滚动更新脚本
# 用法: ./rolling-update-worker.sh <WORKER_ID> [NEW_VERSION]

set -e

WORKER_ID=$1
NEW_VERSION=${2:-"latest"}
ADMIN_API_URL=${ADMIN_API_URL:-"http://localhost:27200"}

if [ -z "$WORKER_ID" ]; then
  echo "❌ Usage: $0 <WORKER_ID> [NEW_VERSION]"
  echo "   Example: $0 worker-1 2.0.0"
  exit 1
fi

echo "🔄 Starting rolling update for $WORKER_ID to version $NEW_VERSION"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 1. 预检查
echo ""
echo "📊 Step 1/7: Pre-flight check..."
STATUS=$(curl -s "$ADMIN_API_URL/admin/worker/$WORKER_ID/status" || echo "{}")
ROOM_COUNT=$(echo "$STATUS" | jq -r '.rooms.count // 0' 2>/dev/null || echo "0")
WORKER_STATUS=$(echo "$STATUS" | jq -r '.status // "unknown"' 2>/dev/null || echo "unknown")

if [ "$WORKER_STATUS" = "unknown" ]; then
  echo "❌ Worker $WORKER_ID not found or admin API not accessible"
  exit 1
fi

echo "  ✓ Worker status: $WORKER_STATUS"
echo "  ✓ Current rooms: $ROOM_COUNT"

# 2. 标记为draining
echo ""
echo "🚫 Step 2/7: Marking worker as draining..."
DRAIN_RESULT=$(curl -s -X POST "$ADMIN_API_URL/admin/worker/$WORKER_ID/drain")
DRAIN_STATUS=$(echo "$DRAIN_RESULT" | jq -r '.status // "failed"')

if [ "$DRAIN_STATUS" != "draining" ]; then
  echo "❌ Failed to mark worker as draining"
  exit 1
fi

echo "  ✓ Worker marked as draining"
sleep 2

# 3. 生成迁移计划
echo ""
echo "📋 Step 3/7: Generating migration plan..."
PLAN=$(curl -s -X POST "$ADMIN_API_URL/admin/cluster/migration/plan" \
  -H "Content-Type: application/json" \
  -d "{\"sourceWorkerId\":\"$WORKER_ID\",\"strategy\":\"balanced\"}")

TOTAL_ROOMS=$(echo "$PLAN" | jq -r '.plan.totalRooms // 0')
ESTIMATED_TIME=$(echo "$PLAN" | jq -r '.plan.estimatedTime // 0')
RISKS=$(echo "$PLAN" | jq -r '.plan.risks // []')

echo "  ✓ Migration plan generated"
echo "    - Total rooms to migrate: $TOTAL_ROOMS"
echo "    - Estimated time: $((ESTIMATED_TIME / 1000))s"

if [ "$TOTAL_ROOMS" -eq 0 ]; then
  echo "  ℹ️  No rooms to migrate, skipping migration"
  MIGRATION_ID=""
else
  # 检查风险
  RISK_COUNT=$(echo "$RISKS" | jq 'length')
  if [ "$RISK_COUNT" -gt 0 ]; then
    echo "  ⚠️  Risks detected:"
    echo "$RISKS" | jq -r '.[] | "    - " + .'
    read -p "  Continue? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      echo "❌ Migration cancelled by user"
      exit 1
    fi
  fi

  # 4. 执行迁移
  echo ""
  echo "🚀 Step 4/7: Executing migration..."
  MIGRATION_RESULT=$(curl -s -X POST "$ADMIN_API_URL/admin/cluster/migration/execute" \
    -H "Content-Type: application/json" \
    -d "{\"sourceWorkerId\":\"$WORKER_ID\",\"strategy\":\"balanced\"}")

  MIGRATION_ID=$(echo "$MIGRATION_RESULT" | jq -r '.migrationId // ""')

  if [ -z "$MIGRATION_ID" ]; then
    echo "❌ Failed to start migration"
    echo "$MIGRATION_RESULT" | jq .
    exit 1
  fi

  echo "  ✓ Migration started: $MIGRATION_ID"

  # 5. 监控迁移进度
  echo ""
  echo "⏳ Step 5/7: Monitoring migration progress..."
  MAX_WAIT=300  # 5分钟超时
  ELAPSED=0

  while [ $ELAPSED -lt $MAX_WAIT ]; do
    PROGRESS=$(curl -s "$ADMIN_API_URL/admin/cluster/migration/$MIGRATION_ID/status")
    STATUS=$(echo "$PROGRESS" | jq -r '.status')
    COMPLETED=$(echo "$PROGRESS" | jq -r '.progress.completed // 0')
    TOTAL=$(echo "$PROGRESS" | jq -r '.progress.total // 0')
    FAILED=$(echo "$PROGRESS" | jq -r '.progress.failed // 0')
    PERCENTAGE=$(echo "$PROGRESS" | jq -r '.progress.percentage // 0')
    
    echo -ne "  Progress: $COMPLETED/$TOTAL ($PERCENTAGE%) - Failed: $FAILED\r"
    
    if [ "$STATUS" = "completed" ]; then
      echo ""
      echo "  ✅ Migration completed"
      break
    elif [ "$STATUS" = "failed" ]; then
      echo ""
      echo "  ❌ Migration failed"
      echo "$PROGRESS" | jq '.errors'
      exit 1
    fi
    
    sleep 5
    ELAPSED=$((ELAPSED + 5))
  done

  if [ $ELAPSED -ge $MAX_WAIT ]; then
    echo ""
    echo "  ⚠️  Migration timeout after ${MAX_WAIT}s"
    read -p "  Continue with restart? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      exit 1
    fi
  fi
fi

# 6. 验证迁移结果
echo ""
echo "🔍 Step 6/7: Verifying migration..."
REMAINING=$(curl -s "$ADMIN_API_URL/admin/worker/$WORKER_ID/status" | jq -r '.rooms.count // 0')
if [ "$REMAINING" -eq 0 ]; then
  echo "  ✅ All rooms migrated"
else
  echo "  ⚠️  Warning: $REMAINING rooms remaining"
  read -p "  Force restart anyway? (y/N) " -n 1 -r
  echo
  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    exit 1
  fi
fi

# 7. 重启Worker
echo ""
echo "🔄 Step 7/7: Restarting worker..."

DEPLOYMENT_TYPE=${DEPLOYMENT_TYPE:-"docker"}

case $DEPLOYMENT_TYPE in
  "k8s"|"kubernetes")
    echo "  Using Kubernetes..."
    kubectl delete pod "$WORKER_ID" --grace-period=30
    ;;
  "docker")
    echo "  Using Docker Compose..."
    docker-compose restart "$WORKER_ID"
    ;;
  "docker-swarm")
    echo "  Using Docker Swarm..."
    docker service update --force "$WORKER_ID"
    ;;
  "systemd")
    echo "  Using systemd..."
    systemctl restart "roomkit-worker@$WORKER_ID"
    ;;
  *)
    echo "  ⚠️  Unknown deployment type: $DEPLOYMENT_TYPE"
    echo "  Please restart worker manually"
    ;;
esac

# 8. 等待新Worker就绪
echo ""
echo "⏳ Waiting for new worker to be ready..."
for i in {1..30}; do
  sleep 2
  NEW_STATUS=$(curl -s "$ADMIN_API_URL/admin/worker/$WORKER_ID/health" | jq -r '.status // "unknown"' 2>/dev/null || echo "unknown")
  if [ "$NEW_STATUS" = "ok" ]; then
    echo "  ✅ Worker is ready"
    break
  fi
  echo -ne "  Checking... ($i/30)\r"
done

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "✅ Rolling update completed for $WORKER_ID"
echo ""
