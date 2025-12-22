/**
 * 多Gateway压力测试 - Docker版本
 * 测试多个Gateway实例的负载分担能力
 */

const WebSocket = require('ws');

interface TestConfig {
  gateway1Port: number;
  gateway2Port: number;
  clientsPerGateway: number;
  messagesPerClient: number;
  messageIntervalMs: number;
}

interface TestResult {
  totalSent: number;
  totalReceived: number;
  successRate: number;
  avgLatency: number;
  maxLatency: number;
  minLatency: number;
  gateway1Clients: number;
  gateway2Clients: number;
  errors: string[];
}

class MultiGatewayStressTest {
  private config: TestConfig;
  private results: TestResult;
  private activeConnections: WebSocket[] = [];
  private messagesSent = 0;
  private messagesReceived = 0;
  private latencies: number[] = [];
  private errors: string[] = [];

  constructor(config: TestConfig) {
    this.config = config;
    this.results = {
      totalSent: 0,
      totalReceived: 0,
      successRate: 0,
      avgLatency: 0,
      maxLatency: 0,
      minLatency: 0,
      gateway1Clients: 0,
      gateway2Clients: 0,
      errors: []
    };
  }

  async runTest(): Promise<TestResult> {
    console.log(`🚀 开始多Gateway压力测试`);
    console.log(`📊 配置: ${this.config.clientsPerGateway}客户端/Gateway, ${this.config.messagesPerClient}消息/客户端`);
    
    const startTime = Date.now();

    try {
      // 并行创建两组客户端连接
      const [gateway1Results, gateway2Results] = await Promise.all([
        this.testGateway('Gateway-1', `ws://localhost:${this.config.gateway1Port}`, this.config.clientsPerGateway),
        this.testGateway('Gateway-2', `ws://localhost:${this.config.gateway2Port}`, this.config.clientsPerGateway)
      ]);

      this.results.gateway1Clients = gateway1Results.connectedClients;
      this.results.gateway2Clients = gateway2Results.connectedClients;

      // 汇总结果
      this.results.totalSent = this.messagesSent;
      this.results.totalReceived = this.messagesReceived;
      this.results.successRate = this.messagesSent > 0 ? (this.messagesReceived / this.messagesSent) * 100 : 0;
      this.results.errors = this.errors;

      if (this.latencies.length > 0) {
        this.results.avgLatency = this.latencies.reduce((a, b) => a + b) / this.latencies.length;
        this.results.maxLatency = Math.max(...this.latencies);
        this.results.minLatency = Math.min(...this.latencies);
      }

      const duration = (Date.now() - startTime) / 1000;
      const messagesPerSecond = this.messagesReceived / duration;

      console.log('\n📈 测试结果:');
      console.log(`总连接数: ${this.results.gateway1Clients + this.results.gateway2Clients}`);
      console.log(`- Gateway-1: ${this.results.gateway1Clients} 连接`);
      console.log(`- Gateway-2: ${this.results.gateway2Clients} 连接`);
      console.log(`发送消息: ${this.results.totalSent}`);
      console.log(`接收消息: ${this.results.totalReceived}`);
      console.log(`成功率: ${this.results.successRate.toFixed(2)}%`);
      console.log(`消息速率: ${messagesPerSecond.toFixed(2)} msg/s`);
      console.log(`平均延迟: ${this.results.avgLatency.toFixed(2)}ms`);
      console.log(`延迟范围: ${this.results.minLatency}ms - ${this.results.maxLatency}ms`);
      
      if (this.errors.length > 0) {
        console.log(`错误数量: ${this.errors.length}`);
        console.log('错误样本:', this.errors.slice(0, 5));
      }

    } catch (error) {
      console.error('测试失败:', error);
      this.results.errors.push(error.message);
    } finally {
      await this.cleanup();
    }

    return this.results;
  }

  private async testGateway(gatewayName: string, url: string, clientCount: number): Promise<{connectedClients: number}> {
    console.log(`🔗 连接到 ${gatewayName} (${url})...`);
    
    const connections: Promise<WebSocket>[] = [];
    
    // 创建连接
    for (let i = 0; i < clientCount; i++) {
      connections.push(this.createConnection(url, `${gatewayName}-Client-${i + 1}`));
    }

    // 等待所有连接建立
    const results = await Promise.allSettled(connections);
    const connectedClients: WebSocket[] = [];

    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        connectedClients.push(result.value);
      } else {
        this.errors.push(`${gatewayName}-Client-${index + 1}: ${result.reason}`);
      }
    });

    console.log(`${gatewayName}: ${connectedClients.length}/${clientCount} 客户端连接成功`);
    
    // 开始发送消息
    if (connectedClients.length > 0) {
      await this.sendMessages(connectedClients, gatewayName);
    }

    return { connectedClients: connectedClients.length };
  }

  private createConnection(url: string, clientId: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timeout = setTimeout(() => {
        reject(new Error(`${clientId} 连接超时`));
      }, 10000);

      ws.on('open', () => {
        clearTimeout(timeout);
        
        // 发送认证消息
        ws.send(JSON.stringify({
          type: 'auth',
          payload: { userId: clientId, token: 'test-token' }
        }));
        
        this.activeConnections.push(ws);
        resolve(ws);
      });

      ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          if (message.type === 'pong') {
            this.messagesReceived++;
            const latency = Date.now() - message.timestamp;
            this.latencies.push(latency);
          }
        } catch (e) {
          // 忽略解析错误
        }
      });

      ws.on('error', (error) => {
        clearTimeout(timeout);
        reject(new Error(`${clientId} 连接错误: ${error.message}`));
      });
    });
  }

  private async sendMessages(connections: WebSocket[], gatewayName: string): Promise<void> {
    console.log(`📤 ${gatewayName}: 开始发送消息...`);
    
    const messageBatches: Promise<void>[] = [];
    
    connections.forEach((ws, index) => {
      messageBatches.push(this.sendClientMessages(ws, `${gatewayName}-${index}`));
    });

    await Promise.all(messageBatches);
  }

  private async sendClientMessages(ws: WebSocket, clientId: string): Promise<void> {
    for (let i = 0; i < this.config.messagesPerClient; i++) {
      if (ws.readyState === WebSocket.OPEN) {
        const message = {
          type: 'ping',
          payload: { message: `Hello from ${clientId}-${i}` },
          timestamp: Date.now()
        };
        
        ws.send(JSON.stringify(message));
        this.messagesSent++;
        
        if (i < this.config.messagesPerClient - 1) {
          await this.delay(this.config.messageIntervalMs);
        }
      }
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private async cleanup(): Promise<void> {
    console.log('🧹 清理连接...');
    
    const closePromises = this.activeConnections.map(ws => {
      return new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
        // 给一点时间让连接关闭
        setTimeout(resolve, 100);
      });
    });

    await Promise.all(closePromises);
    this.activeConnections = [];
  }
}

// 运行测试
async function runStressTest() {
  const config: TestConfig = {
    gateway1Port: 18080,  // Gateway 1
    gateway2Port: 18083,  // Gateway 2 (Docker映射端口)
    clientsPerGateway: 100,  // 每个Gateway 100个客户端
    messagesPerClient: 5,    // 每个客户端发送5条消息
    messageIntervalMs: 50    // 消息间隔50ms
  };

  const test = new MultiGatewayStressTest(config);
  await test.runTest();
}

runStressTest().catch(console.error);