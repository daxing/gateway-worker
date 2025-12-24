#!/bin/bash
# 快速测试脚本 - 使用新的 @gw/client SDK

echo "🎮 Blackjack Test Suite (using @gw/client SDK)"
echo "=============================================="
echo ""

# 检查服务是否运行
check_server() {
  echo "🔍 Checking if servers are running..."
  
  # 检查 Gateway
  if ! curl -s http://localhost:27200/admin/health > /dev/null 2>&1; then
    echo "❌ Gateway not running on port 27200"
    echo "   Run: pnpm dev"
    exit 1
  fi
  
  # 检查 Worker  
  if ! curl -s http://localhost:28200/admin/health > /dev/null 2>&1; then
    echo "❌ Worker not running on port 28200"
    echo "   Run: pnpm dev"
    exit 1
  fi
  
  echo "✅ Servers are running"
  echo ""
}

# 运行测试
run_test() {
  local test_name=$1
  local test_file=$2
  
  echo "▶️  Running: $test_name"
  echo "   File: $test_file"
  echo ""
  
  pnpm exec ts-node "$test_file"
  
  if [ $? -eq 0 ]; then
    echo ""
    echo "✅ $test_name completed successfully"
  else
    echo ""
    echo "❌ $test_name failed"
    return 1
  fi
  
  echo ""
  echo "---"
  echo ""
}

# 主菜单
show_menu() {
  echo "Select a test to run:"
  echo ""
  echo "1) Simple Test Client (basic connection test)"
  echo "2) Play Game (complete game flow)"
  echo "3) Multi-Player Test (3 bots playing together)"
  echo "4) Run All Tests"
  echo "5) Exit"
  echo ""
  read -p "Enter choice [1-5]: " choice
  
  case $choice in
    1)
      run_test "Simple Test Client" "test-client.ts"
      ;;
    2)
      run_test "Play Game" "play-game.ts"
      ;;
    3)
      run_test "Multi-Player Test" "multi-player-test.ts"
      ;;
    4)
      echo "Running all tests..."
      echo ""
      run_test "Simple Test Client" "test-client.ts"
      sleep 2
      run_test "Play Game" "play-game.ts"
      sleep 2
      run_test "Multi-Player Test" "multi-player-test.ts"
      ;;
    5)
      echo "Goodbye! 👋"
      exit 0
      ;;
    *)
      echo "Invalid choice"
      ;;
  esac
  
  echo ""
  read -p "Press Enter to continue..."
  clear
  show_menu
}

# 主程序
cd "$(dirname "$0")"

check_server

clear
show_menu
