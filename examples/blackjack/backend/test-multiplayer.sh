#!/bin/bash

# Blackjack 多玩家测试脚本
# 启动多个测试客户端同时玩游戏

echo "🎰 Starting Blackjack Multi-Player Test"
echo "========================================"
echo

# 检查服务是否运行
if ! nc -z localhost 27100 2>/dev/null; then
    echo "❌ Gateway not running on port 27100"
    echo "   Please start: cd examples/blackjack/backend && npx ts-node src/gateway.ts"
    exit 1
fi

echo "✅ Gateway is running"
echo

# 启动玩家
PLAYERS=("Alice" "Bob" "Charlie")
ROOM_ID="blackjack-game-$(date +%s)"

echo "🎮 Starting ${#PLAYERS[@]} players in room: $ROOM_ID"
echo

for i in "${!PLAYERS[@]}"; do
    PLAYER="${PLAYERS[$i]}"
    PLAYER_ID="player_$(echo $PLAYER | tr '[:upper:]' '[:lower:]')"
    
    echo "👤 Starting $PLAYER..."
    
    PLAYER_ID=$PLAYER_ID WS_URL="ws://localhost:27100/ws" \
        npx ts-node play-game.ts \
        > /tmp/blackjack-${PLAYER}.log 2>&1 &
    
    PID=$!
    echo "   PID: $PID, Log: /tmp/blackjack-${PLAYER}.log"
    
    # 稍微延迟以避免同时连接
    sleep 1
done

echo
echo "✅ All players started!"
echo
echo "📊 Monitor the game:"
echo "   • Dashboard: http://localhost:5174"
echo "   • Logs: tail -f /tmp/blackjack-*.log"
echo "   • Room API: curl http://localhost:5174/api/admin/rooms"
echo
echo "🛑 To stop all players: pkill -f play-game.ts"
echo

# 显示日志
echo "📜 Tailing logs (Ctrl+C to exit)..."
sleep 2
tail -f /tmp/blackjack-*.log
