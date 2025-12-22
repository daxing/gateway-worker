/**
 * 多Gateway压力测试 - 简单版本
 * 测试两个Gateway实例的负载分担能力
 */

import WebSocket from 'ws';

interface TestConfig {
  gateway1Port: number;
  gateway2Port: number;
  clientsPerGateway: number;
  messagesPerClient: number;
  messageIntervalMs: number;
}

interface GatewayResult {
  connectedClients: number;
  messagesSent: number;
  messagesReceived: number;
  avgLatency: number;
  errors: string[];
}

interface TestResult {
  gateway1: GatewayResult;
  gateway2: GatewayResult;
  total: {
    clients: number;
    sent: number;
    received: number;
    successRate: number;
    avgLatency: number;
    messagesPerSecond: number;
  };
}

class MultiGatewayTest {
  private config: TestConfig;
  private startTime: number = 0;

  constructor(config: TestConfig) {
    this.config = config;
  }

  async runTest(): Promise<TestResult> {
    console.log('🚀 开始多Gateway负载测试');
    console.log(`📊 配置: ${this.config.clientsPerGateway}客户端/Gateway × 2个Gateway`);
    console.log(`📨 每客户端发送: ${this.config.messagesPerClient}条消息`);
    
    this.startTime = Date.now();

    try {
      // 并行测试两个Gateway
      const [gateway1Result, gateway2Result] = await Promise.all([
        this.testGateway('Gateway-1', this.config.gateway1Port),
        this.testGateway('Gateway-2', this.config.gateway2Port)
      ]);

      const totalDuration = (Date.now() - this.startTime) / 1000;
      const totalReceived = gateway1Result.messagesReceived + gateway2Result.messagesReceived;
      const totalSent = gateway1Result.messagesSent + gateway2Result.messagesSent;

      const result: TestResult = {
        gateway1: gateway1Result,
        gateway2: gateway2Result,
        total: {
          clients: gateway1Result.connectedClients + gateway2Result.connectedClients,
          sent: totalSent,
          received: totalReceived,
          successRate: totalSent > 0 ? (totalReceived / totalSent) * 100 : 0,
          avgLatency: (gateway1Result.avgLatency + gateway2Result.avgLatency) / 2,
          messagesPerSecond: totalReceived / totalDuration
        }
      };

      this.printResults(result, totalDuration);
      return result;

    } catch (error) {
      console.error('❌ 测试失败:', error);
      throw error;
    }
  }

  private async testGateway(gatewayName: string, port: number): Promise<GatewayResult> {
    const url = `ws://localhost:${port}`;
    console.log(`🔗 测试 ${gatewayName} (${url})...`);

    const result: GatewayResult = {
      connectedClients: 0,
      messagesSent: 0,
      messagesReceived: 0,
      avgLatency: 0,
      errors: []
    };

    const connections: WebSocket[] = [];
    const latencies: number[] = [];

    try {
      // 创建连接
      for (let i = 0; i < this.config.clientsPerGateway; i++) {
        try {
          const ws = await this.createConnection(url, `${gatewayName}-Client-${i + 1}`);
          connections.push(ws);
          result.connectedClients++;

          // 设置消息监听
          ws.on('message', (data: any) => {
            try {
              const message = JSON.parse(data.toString());
              if (message.type === 'pong') {
                result.messagesReceived++;
                const latency = Date.now() - message.timestamp;
                latencies.push(latency);
              }
            } catch (e) {
              // 忽略解析错误
            }
          });
        } catch (error) {
          result.errors.push(`Client-${i + 1}: ${(error as Error).message}`);
        }
      }

      console.log(`${gatewayName}: ${result.connectedClients}/${this.config.clientsPerGateway} 连接成功`);

      // 发送消息
      if (connections.length > 0) {
        await this.sendMessages(connections, result);
        
        // 等待所有响应
        await this.waitForResponses(3000);
        
        // 清理连接
        await this.cleanup(connections);
      }

      // 计算平均延迟
      if (latencies.length > 0) {
        result.avgLatency = latencies.reduce((a, b) => a + b) / latencies.length;
      }

    } catch (error) {
      result.errors.push(`Gateway error: ${(error as Error).message}`);
    }

    return result;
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

      ws.on('error', (error: any) => {
        clearTimeout(timeout);
        reject(error);
      });
    });
  }

  private async sendMessages(connections: WebSocket[], result: GatewayResult): Promise<void> {
    const sendPromises: Promise<void>[] = [];

    connections.forEach((ws, clientIndex) => {
      for (let msgIndex = 0; msgIndex < this.config.messagesPerClient; msgIndex++) {
        sendPromises.push(
          this.sendMessage(ws, `Client-${clientIndex}-Msg-${msgIndex}`, result)
        );
      }
    });

    await Promise.all(sendPromises);
  }

  private async sendMessage(ws: WebSocket, messageId: string, result: GatewayResult): Promise<void> {
    return new Promise((resolve) => {
      if (ws.readyState === WebSocket.OPEN) {
        const message = {
          type: 'ping',
          payload: { id: messageId },
          timestamp: Date.now()
        };
        
        ws.send(JSON.stringify(message));
        result.messagesSent++;
      }
      resolve();
    });
  }

  private waitForResponses(timeoutMs: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, timeoutMs));
  }

  private async cleanup(connections: WebSocket[]): Promise<void> {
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

  private printResults(result: TestResult, duration: number): void {
    console.log('\n📈 测试结果汇总:');
    console.log('='.repeat(50));
    
    console.log(`🏁 总体指标:`);
    console.log(`  总连接数: ${result.total.clients}`);
    console.log(`  发送消息: ${result.total.sent}`);
    console.log(`  接收消息: ${result.total.received}`);
    console.log(`  成功率: ${result.total.successRate.toFixed(2)}%`);
    console.log(`  吞吐量: ${result.total.messagesPerSecond.toFixed(2)} msg/s`);
    console.log(`  平均延迟: ${result.total.avgLatency.toFixed(2)}ms`);
    console.log(`  总耗时: ${duration.toFixed(2)}s`);
    
    console.log(`\n🎯 Gateway-1 详情:`);
    console.log(`  连接数: ${result.gateway1.connectedClients}`);
    console.log(`  消息: ${result.gateway1.messagesReceived}/${result.gateway1.messagesSent} (${((result.gateway1.messagesReceived/result.gateway1.messagesSent)*100).toFixed(1)}%)`);
    console.log(`  延迟: ${result.gateway1.avgLatency.toFixed(2)}ms`);
    if (result.gateway1.errors.length > 0) {
      console.log(`  错误: ${result.gateway1.errors.length}个`);
    }
    
    console.log(`\n🎯 Gateway-2 详情:`);
    console.log(`  连接数: ${result.gateway2.connectedClients}`);
    console.log(`  消息: ${result.gateway2.messagesReceived}/${result.gateway2.messagesSent} (${((result.gateway2.messagesReceived/result.gateway2.messagesSent)*100).toFixed(1)}%)`);
    console.log(`  延迟: ${result.gateway2.avgLatency.toFixed(2)}ms`);
    if (result.gateway2.errors.length > 0) {
      console.log(`  错误: ${result.gateway2.errors.length}个`);
    }

    // 负载均衡分析
    const loadBalance = Math.abs(result.gateway1.connectedClients - result.gateway2.connectedClients);
    console.log(`\n⚖️  负载均衡: ${loadBalance === 0 ? '完美' : `差异${loadBalance}个连接`}`);
  }
}

// 执行测试
async function runMultiGatewayTest() {
  const config: TestConfig = {
    gateway1Port: 18080,
    gateway2Port: 18083,
    clientsPerGateway: 50,    // 每个Gateway 50个客户端
    messagesPerClient: 3,     // 每个客户端3条消息
    messageIntervalMs: 50     // 消息间隔
  };

  const test = new MultiGatewayTest(config);
  
  try {
    await test.runTest();
    console.log('\n✅ 多Gateway测试完成!');
  } catch (error) {
    console.error('\n❌ 测试失败:', error);
    process.exit(1);
  }
}

// 检查命令行参数
if (process.argv.includes('--help')) {
  console.log('用法:');
  console.log('  npx ts-node multi-gateway-test.ts    # 默认配置');
  console.log('  npx ts-node multi-gateway-test.ts --help   # 显示帮助');
  process.exit(0);
}

runMultiGatewayTest();