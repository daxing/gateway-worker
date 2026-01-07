#!/bin/bash
# Gateway节点滚动更新脚本
# 用法: ./rolling-update-gateway.sh <GATEWAY_ID> [NEW_VERSION]

set -e

GATEWAY_ID=$1
NEW_VERSION=${2:-"latest"}
ADMIN_API_URL=${ADMIN_API_URL:-"http://localhost:27200"}
DEPLOYMENT_TYPE=${DEPLOYMENT_TYPE:-"kubernetes"}
MAX_WAIT=${MAX_WAIT:-300}

if [ -z "$GATEWAY_ID" ]; then
  echo "Usage: $0 <GATEWAY_ID> [NEW_VERSION]"
  exit 1
fi

echo "🚀 Gateway Rolling Update"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Gateway ID: $GATEWAY_ID"
echo "  New Version: $NEW_VERSION"
echo "  Admin API: $ADMIN_API_URL"
echo "  Deployment: $DEPLOYMENT_TYPE"
echo ""

# Step 1: 预检查
echo "Step 1/6: Pre-flight checks"
echo "─────────────────────────────────────────"

CLUSTER_STATUS=$(curl -s "$ADMIN_API_URL/admin/cluster/status")
GATEWAY_INFO=$(echo "$CLUSTER_STATUS" | jq -r ".gateways[] | select(.id == \"$GATEWAY_ID\")")

if [ -z "$GATEWAY_INFO" ]; then
  echo "  ❌ Gateway $GATEWAY_ID not found in cluster"
  exit 1
fi

CONNECTION_COUNT=$(echo "$GATEWAY_INFO" | jq -r '.connections')
MAX_CONNECTIONS=$(echo "$GATEWAY_INFO" | jq -r '.maxConnections')
LOAD=$(echo "$GATEWAY_INFO" | jq -r '.load')

echo "  ✓ Gateway found"
echo "  - Active connections: $CONNECTION_COUNT"
echo "  - Max connections: $MAX_CONNECTIONS"
echo "  - Current load: $LOAD%"

# 检查是否有其他可用Gateway
AVAILABLE_GATEWAYS=$(echo "$CLUSTER_STATUS" | jq -r "[.gateways[] | select(.id != \"$GATEWAY_ID\" and .status == \"active\")] | length")

if [ "$AVAILABLE_GATEWAYS" -eq 0 ]; then
  echo "  ⚠️  WARNING: No other active gateways available"
  echo "  All connections will be dropped and need to reconnect"
  read -p "  Continue? (y/N) " -n 1 -r
  echo
  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    exit 1
  fi
fi

echo ""

# Step 2: 标记Gateway为排空状态
echo "Step 2/6: Mark gateway as draining"
echo "─────────────────────────────────────────"

DRAIN_RESULT=$(curl -s -X POST "$ADMIN_API_URL/admin/gateway/$GATEWAY_ID/drain")
DRAIN_STATUS=$(echo "$DRAIN_RESULT" | jq -r '.status')

if [ "$DRAIN_STATUS" != "draining" ]; then
  echo "  ❌ Failed to mark gateway as draining"
  echo "  $DRAIN_RESULT"
  exit 1
fi

echo "  ✓ Gateway marked as draining"
echo "  - New connections will be rejected"
echo "  - Existing connections remain active"
echo ""

# Step 3: 通知所有客户端重连
echo "Step 3/6: Notify clients to reconnect"
echo "─────────────────────────────────────────"

if [ "$CONNECTION_COUNT" -gt 0 ]; then
  NOTIFY_RESULT=$(curl -s -X POST "$ADMIN_API_URL/admin/gateway/$GATEWAY_ID/notify-reconnect" \
    -H "Content-Type: application/json" \
    -d "{\"gracePeriod\": 3000}")
  
  NOTIFIED=$(echo "$NOTIFY_RESULT" | jq -r '.notified')
  FAILED=$(echo "$NOTIFY_RESULT" | jq -r '.failed')
  
  echo "  ✓ Reconnection notification sent"
  echo "  - Notified: $NOTIFIED clients"
  echo "  - Failed: $FAILED clients"
  
  if [ "$NOTIFIED" -gt 0 ]; then
    echo "  ⏳ Waiting for clients to reconnect (grace period)..."
    sleep 5
  fi
else
  echo "  ⏭  No active connections, skipping notification"
fi

echo ""

# Step 4: 监控连接迁移
echo "Step 4/6: Monitor connection migration"
echo "─────────────────────────────────────────"

if [ "$CONNECTION_COUNT" -gt 0 ]; then
  WAIT_TIME=0
  LAST_COUNT=$CONNECTION_COUNT
  
  while [ $WAIT_TIME -lt $MAX_WAIT ]; do
    sleep 5
    WAIT_TIME=$((WAIT_TIME + 5))
    
    CURRENT_STATUS=$(curl -s "$ADMIN_API_URL/admin/cluster/status")
    CURRENT_GATEWAY=$(echo "$CURRENT_STATUS" | jq -r ".gateways[] | select(.id == \"$GATEWAY_ID\")")
    CURRENT_CONNECTIONS=$(echo "$CURRENT_GATEWAY" | jq -r '.connections')
    
    echo "  ⏳ [$WAIT_TIME/${MAX_WAIT}s] Connections: $LAST_COUNT → $CURRENT_CONNECTIONS"
    
    if [ "$CURRENT_CONNECTIONS" -eq 0 ]; then
      echo "  ✅ All connections migrated"
      break
    fi
    
    LAST_COUNT=$CURRENT_CONNECTIONS
  done
  
  if [ "$CURRENT_CONNECTIONS" -gt 0 ]; then
    echo "  ⚠️  Still $CURRENT_CONNECTIONS connections remaining after ${MAX_WAIT}s"
    read -p "  Force shutdown? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      echo "  ❌ Update cancelled"
      # 恢复Gateway状态
      curl -s -X POST "$ADMIN_API_URL/admin/gateway/$GATEWAY_ID/activate" > /dev/null
      exit 1
    fi
  fi
else
  echo "  ⏭  No connections to migrate"
fi

echo ""

# Step 5: 重启Gateway
echo "Step 5/6: Restart gateway"
echo "─────────────────────────────────────────"

case $DEPLOYMENT_TYPE in
  kubernetes|k8s)
    echo "  🔄 Updating Kubernetes deployment..."
    kubectl set image deployment/gateway-$GATEWAY_ID gateway=gateway:$NEW_VERSION
    kubectl rollout status deployment/gateway-$GATEWAY_ID --timeout=120s
    ;;
  
  docker)
    echo "  🔄 Restarting Docker container..."
    docker stop gateway-$GATEWAY_ID
    docker rm gateway-$GATEWAY_ID
    docker run -d --name gateway-$GATEWAY_ID \
      --network roomkit \
      -e GATEWAY_ID=$GATEWAY_ID \
      gateway:$NEW_VERSION
    ;;
  
  docker-swarm)
    echo "  🔄 Updating Docker Swarm service..."
    docker service update --image gateway:$NEW_VERSION gateway-$GATEWAY_ID
    ;;
  
  systemd)
    echo "  🔄 Restarting systemd service..."
    sudo systemctl restart roomkit-gateway-$GATEWAY_ID
    ;;
  
  *)
    echo "  ⚠️  Unknown deployment type: $DEPLOYMENT_TYPE"
    echo "  Please restart gateway-$GATEWAY_ID manually"
    read -p "  Press Enter when ready..." -r
    ;;
esac

echo "  ✓ Gateway restart initiated"
echo ""

# Step 6: 验证新节点
echo "Step 6/6: Verify new gateway"
echo "─────────────────────────────────────────"

echo "  ⏳ Waiting for gateway to register..."
sleep 10

VERIFY_COUNT=0
MAX_VERIFY=12

while [ $VERIFY_COUNT -lt $MAX_VERIFY ]; do
  VERIFY_STATUS=$(curl -s "$ADMIN_API_URL/admin/cluster/status")
  NEW_GATEWAY=$(echo "$VERIFY_STATUS" | jq -r ".gateways[] | select(.id == \"$GATEWAY_ID\")")
  
  if [ -n "$NEW_GATEWAY" ]; then
    NEW_STATUS=$(echo "$NEW_GATEWAY" | jq -r '.status')
    NEW_CONNECTIONS=$(echo "$NEW_GATEWAY" | jq -r '.connections')
    
    if [ "$NEW_STATUS" = "active" ]; then
      echo "  ✅ Gateway verified"
      echo "  - Status: $NEW_STATUS"
      echo "  - Connections: $NEW_CONNECTIONS"
      break
    else
      echo "  ⏳ Gateway status: $NEW_STATUS (waiting for active...)"
    fi
  else
    echo "  ⏳ Gateway not yet registered..."
  fi
  
  sleep 5
  VERIFY_COUNT=$((VERIFY_COUNT + 1))
done

if [ $VERIFY_COUNT -ge $MAX_VERIFY ]; then
  echo "  ❌ Gateway verification timed out"
  echo "  Please check gateway logs manually"
  exit 1
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "✅ Gateway $GATEWAY_ID rolling update completed"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
