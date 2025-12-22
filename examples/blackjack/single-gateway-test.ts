/**
 * 单Gateway压力测试 - 用于多Gateway环境
 */

import WebSocket from 'ws';

interface TestConfig {
  gatewayPort: number;
  clientCount: number;
  messagesPerClient: number;
  messageIntervalMs: number;
}

class SingleGatewayTest {
  private config: TestConfig;

  constructor(config: TestConfig) {
    this.config = config;
  }

  async runTest() {
    console.log('🚀 开始单Gateway负载测试');
    console.log(`📊 配置: ${this.config.clientCount}个客户端, ${this.config.messagesPerClient}消息/客户端`);
    
    const startTime = Date.now();
    const connections: WebSocket[] = [];
    const latencies: number[] = [];
    let messagesSent = 0;
    let messagesReceived = 0;
    const errors: string[] = [];

    try {
      // 创建连接
      console.log('🔗 建立连接...');
      for (let i = 0; i < this.config.clientCount; i++) {
        try {
          const ws = await this.createConnection(`ws://localhost:${this.config.gatewayPort}`, `Client-${i + 1}`);
          connections.push(ws);

          ws.on('message', (data: WebSocket.Data) => {
            try {
              const message = JSON.parse(data.toString());
              if (message.type === 'pong') {
                messagesReceived++;
                const latency = Date.now() - message.timestamp;
                latencies.push(latency);
              }
            } catch (e) {
              // 忽略解析错误
            }
          });
        } catch (error: any) {
          errors.push(`Client-${i + 1}: ${error.message}`);
        }
      }

      console.log(`📈 连接数: ${connections.length}/${this.config.clientCount}`);

      // 发送消息
      console.log('📤 发送消息...');
      for (const ws of connections) {
        for (let i = 0; i < this.config.messagesPerClient; i++) {
          if (ws.readyState === WebSocket.OPEN) {
            const message = {
              type: 'ping',
              payload: { message: `Test message ${i}` },
              timestamp: Date.now()
            };
            
            ws.send(JSON.stringify(message));
            messagesSent++;
          }
          
          if (i < this.config.messagesPerClient - 1) {
            await this.delay(this.config.messageIntervalMs);
          }
        }
      }

      console.log('⏳ 等待响应...');
      await this.delay(3000);

      // 清理连接
      await this.cleanup(connections);

      const duration = (Date.now() - startTime) / 1000;
      const messagesPerSecond = messagesReceived / duration;
      const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b) / latencies.length : 0;
      const successRate = messagesSent > 0 ? (messagesReceived / messagesSent) * 100 : 0;

      console.log('\n📈 测试结果:');
      console.log(`连接数: ${connections.length}`);
      console.log(`发送消息: ${messagesSent}`);
      console.log(`接收消息: ${messagesReceived}`);
      console.log(`成功率: ${successRate.toFixed(2)}%`);
      console.log(`消息速率: ${messagesPerSecond.toFixed(2)} msg/s`);
      console.log(`平均延迟: ${avgLatency.toFixed(2)}ms`);
      console.log(`测试耗时: ${duration.toFixed(2)}s`);
      
      if (errors.length > 0) {
        console.log(`错误数量: ${errors.length}`);
        console.log('错误样本:', errors.slice(0, 3));
      }

    } catch (error) {
      console.error('测试失败:', error);
    }
  }

  private createConnection(url: string, clientId: string): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timeout = setTimeout(() => {
        reject(new Error(`连接超时`));
      }, 5000);

      ws.on('open', () => {
        clearTimeout(timeout);
        
        // 发送认证
        ws.send(JSON.stringify({
          type: 'auth',
          payload: { userId: clientId, token: 'test-token' }
        }));
        
        resolve(ws);
      });

      ws.on('error', (error: Error) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private async cleanup(connections: WebSocket[]): Promise<void> {
    console.log('🧹 清理连接...');
    
    const closePromises = connections.map(ws => {
      return new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.close();
        }
        setTimeout(resolve, 100);
      });
    });

    await Promise.all(closePromises);
  }
}

// 运行测试
async function runTest() {
  const config: TestConfig = {
    gatewayPort: 27100,      // 新的Gateway端口
    clientCount: 100,        // 100个客户端
    messagesPerClient: 5,    // 每个客户端5条消息
    messageIntervalMs: 20    // 20ms间隔
  };

  const test = new SingleGatewayTest(config);
  await test.runTest();
}

runTest().catch(console.error);