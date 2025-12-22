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
echo "  Dashboard Port: ${GW_DASHBOARD_PORT}"

npx tsx server/index.ts
