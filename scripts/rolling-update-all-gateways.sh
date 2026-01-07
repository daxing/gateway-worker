#!/bin/bash
# 批量Gateway滚动更新脚本
# 用法: ./rolling-update-all-gateways.sh [NEW_VERSION]

set -e

NEW_VERSION=${1:-"latest"}
ADMIN_API_URL=${ADMIN_API_URL:-"http://localhost:27200"}
WAIT_BETWEEN=${WAIT_BETWEEN:-30}

echo "🔄 Starting rolling update for all gateways to version $NEW_VERSION"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# 获取所有Gateway列表
echo "📋 Fetching gateway list..."
CLUSTER_STATUS=$(curl -s "$ADMIN_API_URL/admin/cluster/status")
GATEWAYS=$(echo "$CLUSTER_STATUS" | jq -r '.gateways[].id')

if [ -z "$GATEWAYS" ]; then
  echo "❌ No gateways found"
  exit 1
fi

GATEWAY_COUNT=$(echo "$GATEWAYS" | wc -l)
echo "  ✓ Found $GATEWAY_COUNT gateways"

if [ "$GATEWAY_COUNT" -eq 1 ]; then
  echo ""
  echo "⚠️  WARNING: Only one gateway found!"
  echo "Updating the only gateway will cause service interruption."
  echo "All clients will need to reconnect after the update."
  echo ""
  read -p "Continue with single gateway update? (y/N) " -n 1 -r
  echo
  if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    echo "❌ Cancelled by user"
    exit 1
  fi
fi

echo ""
echo "Gateways to update:"
echo "$GATEWAYS" | sed 's/^/  - /'
echo ""

read -p "Continue with rolling update? (y/N) " -n 1 -r
echo
if [[ ! $REPLY =~ ^[Yy]$ ]]; then
  echo "❌ Cancelled by user"
  exit 1
fi

# 逐个更新Gateway
CURRENT=1
FAILED_GATEWAYS=()

for GATEWAY in $GATEWAYS; do
  echo ""
  echo "═══════════════════════════════════════════"
  echo "Updating gateway $CURRENT/$GATEWAY_COUNT: $GATEWAY"
  echo "═══════════════════════════════════════════"
  
  if ./scripts/rolling-update-gateway.sh "$GATEWAY" "$NEW_VERSION"; then
    echo "  ✅ $GATEWAY updated successfully"
    
    if [ $CURRENT -lt $GATEWAY_COUNT ]; then
      echo "  ⏸  Waiting ${WAIT_BETWEEN}s before next gateway..."
      sleep "$WAIT_BETWEEN"
    fi
  else
    echo "  ❌ Failed to update $GATEWAY"
    FAILED_GATEWAYS+=("$GATEWAY")
    
    read -p "  Continue with remaining gateways? (y/N) " -n 1 -r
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
echo "Total gateways: $GATEWAY_COUNT"
echo "Successfully updated: $((GATEWAY_COUNT - ${#FAILED_GATEWAYS[@]}))"
echo "Failed: ${#FAILED_GATEWAYS[@]}"

if [ ${#FAILED_GATEWAYS[@]} -gt 0 ]; then
  echo ""
  echo "Failed gateways:"
  for GATEWAY in "${FAILED_GATEWAYS[@]}"; do
    echo "  - $GATEWAY"
  done
  exit 1
else
  echo ""
  echo "✅ All gateways updated successfully"
fi
