#!/bin/bash

# Admin Dashboard 启动脚本

# 使用 blackjack 游戏的环境变量
ENV_FILE="../../examples/blackjack/backend/.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "Error: 找不到环境变量文件: $ENV_FILE"
  exit 1
fi

echo "Loading environment variables from $ENV_FILE"
export $(grep -v '^#' $ENV_FILE | xargs)

echo "Starting Admin Dashboard..."
echo "  Redis: ${GW_REDIS_HOST}:${GW_REDIS_PORT}"
echo "  Redis Password: ${GW_REDIS_PASSWORD:+[已设置]}"
echo "  Dashboard Port: ${GW_DASHBOARD_PORT}"

# 检查必要的环境变量
if [ -z "$GW_REDIS_PASSWORD" ]; then
  echo "⚠️  警告: GW_REDIS_PASSWORD 未设置，如果 Redis 有密码将无法连接"
fi

# 启动后端服务
npx tsx server/index.ts &
SERVER_PID=$!

# 等待后端启动
sleep 2

# 启动前端开发服务器
cd "$(dirname "$0")"
npm run dev:client &
CLIENT_PID=$!

echo ""
echo "✅ Admin Dashboard 已启动！"
echo "   后端: http://localhost:${GW_DASHBOARD_PORT}"
echo "   前端: http://localhost:5174"
echo ""
echo "按 Ctrl+C 停止服务"

# 等待进程
wait $SERVER_PID $CLIENT_PID
