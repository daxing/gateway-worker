# Multi-Gateway Startup Script
# 使用Docker容器解决端口冲突问题

echo "停止并删除现有容器..."
docker compose -f docker-compose.multi-gateway.yml down

echo "构建镜像..."
cd ../../
docker build -t gateway-worker-lab/gateway -f Dockerfile.gateway .
docker build -t gateway-worker-lab/worker -f Dockerfile.worker .
cd examples/blackjack

echo "启动多Gateway集群..."
docker compose -f docker-compose.multi-gateway.yml up -d

echo "等待服务启动..."
sleep 10

echo "检查服务状态..."
docker compose -f docker-compose.multi-gateway.yml ps

echo "====================="
echo "Gateway 1: ws://localhost:18080 (Admin: http://localhost:18081)"
echo "Gateway 2: ws://localhost:18083 (Admin: http://localhost:18084)" 
echo "Worker:    Admin: http://localhost:18082"
echo "Redis:     localhost:6379"
echo "====================="

echo "测试Gateway连接..."
echo "Gateway 1 健康检查:"
curl -s http://localhost:18081/health 2>/dev/null && echo " ✓ Gateway 1 运行正常" || echo " ✗ Gateway 1 未响应"

echo "Gateway 2 健康检查:"
curl -s http://localhost:18084/health 2>/dev/null && echo " ✓ Gateway 2 运行正常" || echo " ✗ Gateway 2 未响应"

echo "Worker 健康检查:"
curl -s http://localhost:18082/health 2>/dev/null && echo " ✓ Worker 运行正常" || echo " ✗ Worker 未响应"

echo ""
echo "使用以下命令查看日志:"
echo "docker compose -f docker-compose.multi-gateway.yml logs gateway1"
echo "docker compose -f docker-compose.multi-gateway.yml logs gateway2" 
echo "docker compose -f docker-compose.multi-gateway.yml logs worker"