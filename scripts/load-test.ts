#!/usr/bin/env ts-node
/**
 * Gateway-Worker 负载测试工具
 * 
 * 测试场景：
 * 1. 连接建立速率
 * 2. 消息吞吐量
 * 3. 房间并发操作
 * 4. 系统稳定性
 * 
 * 使用方式:
 *   npx ts-node scripts/load-test.ts --scenario connections --clients 1000
 *   npx ts-node scripts/load-test.ts --scenario messages --clients 100 --duration 60
 *   npx ts-node scripts/load-test.ts --scenario rooms --rooms 100 --players 4
 */

import WebSocket from 'ws';
import { MessageId } from '../packages/shared/src';
import { performance } from 'perf_hooks';

interface TestConfig {
  wsUrl: string;
  scenario: 'connections' | 'messages' | 'rooms' | 'stress';
  clients: number;
  duration: number; // 秒
  messageRate: number; // 每秒消息数
  roomCount?: number;
  playersPerRoom?: number;
}

interface Metrics {
  connectionsSucceeded: number;
  connectionsFailed: number;
  messagesSent: number;
  messagesReceived: number;
  errors: number;
  latencies: number[];
  startTime: number;
  endTime: number;
}

class LoadTestClient {
  private ws: WebSocket | null = null;
  private userId: string;
  private roomId: string | null = null;
  private connected = false;
  private authenticated = false;
  private messageHandlers = new Map<number, (payload: any) => void>();

  constructor(userId: string) {
    this.userId = userId;
  }

  async connect(url: string): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve(false);
      }, 5000);

      this.ws = new WebSocket(url);

      this.ws.on('open', () => {
        clearTimeout(timeout);
        this.connected = true;
        resolve(true);
      });

      this.ws.on('error', () => {
        clearTimeout(timeout);
        resolve(false);
      });

      this.ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          const handler = this.messageHandlers.get(msg.msgId);
          if (handler) {
            handler(msg.payload);
          }
        } catch (e) {
          // ignore
        }
      });
    });
  }

  async authenticate(token: string): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(false), 5000);

      this.messageHandlers.set(MessageId.AUTH_RES, (payload) => {
        clearTimeout(timeout);
        this.authenticated = payload.success;
        resolve(payload.success);
      });

      this.send(MessageId.AUTH_REQ, { token });
    });
  }

  async createRoom(gameType: string): Promise<string | null> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(null), 5000);

      this.messageHandlers.set(MessageId.CREATE_ROOM_RES, (payload) => {
        clearTimeout(timeout);
        if (payload.success) {
          this.roomId = payload.roomId;
          resolve(payload.roomId);
        } else {
          resolve(null);
        }
      });

      this.send(MessageId.CREATE_ROOM_REQ, { gameType, maxPlayers: 4 });
    });
  }

  async joinRoom(roomId: string): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(false), 5000);

      this.messageHandlers.set(MessageId.JOIN_ROOM_RES, (payload) => {
        clearTimeout(timeout);
        if (payload.success) {
          this.roomId = roomId;
          resolve(true);
        } else {
          resolve(false);
        }
      });

      this.send(MessageId.JOIN_ROOM_REQ, { roomId });
    });
  }

  send(msgId: number, payload: any): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ msgId, payload }));
    }
  }

  sendWithLatency(msgId: number, payload: any): Promise<number> {
    const startTime = performance.now();
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(-1), 5000);

      this.messageHandlers.set(msgId + 1, () => {
        clearTimeout(timeout);
        const latency = performance.now() - startTime;
        resolve(latency);
      });

      this.send(msgId, payload);
    });
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.authenticated = false;
  }

  isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  isAuthenticated(): boolean {
    return this.authenticated;
  }
}

class LoadTester {
  private config: TestConfig;
  private metrics: Metrics;
  private clients: LoadTestClient[] = [];

  constructor(config: TestConfig) {
    this.config = config;
    this.metrics = {
      connectionsSucceeded: 0,
      connectionsFailed: 0,
      messagesSent: 0,
      messagesReceived: 0,
      errors: 0,
      latencies: [],
      startTime: 0,
      endTime: 0,
    };
  }

  async run(): Promise<void> {
    console.log('\n=== Gateway-Worker 负载测试 ===');
    console.log(`场景: ${this.config.scenario}`);
    console.log(`客户端数: ${this.config.clients}`);
    console.log(`持续时间: ${this.config.duration}秒`);
    console.log(`服务器: ${this.config.wsUrl}\n`);

    this.metrics.startTime = Date.now();

    switch (this.config.scenario) {
      case 'connections':
        await this.testConnections();
        break;
      case 'messages':
        await this.testMessages();
        break;
      case 'rooms':
        await this.testRooms();
        break;
      case 'stress':
        await this.testStress();
        break;
    }

    this.metrics.endTime = Date.now();
    this.printResults();
    await this.cleanup();
  }

  private async testConnections(): Promise<void> {
    console.log('测试连接建立...');
    
    const batchSize = 50;
    const batches = Math.ceil(this.config.clients / batchSize);

    for (let i = 0; i < batches; i++) {
      const batchClients = Math.min(batchSize, this.config.clients - i * batchSize);
      const promises = [];

      for (let j = 0; j < batchClients; j++) {
        const clientId = i * batchSize + j;
        const client = new LoadTestClient(`user_${clientId}`);
        this.clients.push(client);
        
        promises.push(
          client.connect(this.config.wsUrl).then((success) => {
            if (success) {
              this.metrics.connectionsSucceeded++;
            } else {
              this.metrics.connectionsFailed++;
            }
          }),
        );
      }

      await Promise.all(promises);
      
      const progress = ((i + 1) / batches * 100).toFixed(1);
      process.stdout.write(`\r进度: ${progress}% (${this.metrics.connectionsSucceeded}/${this.config.clients})`);
    }

    console.log('\n连接建立完成');
  }

  private async testMessages(): Promise<void> {
    console.log('建立连接...');
    await this.testConnections();

    console.log('\n鉴权客户端...');
    const authPromises = this.clients.map((client, i) =>
      client.authenticate(`token_user_${i}`),
    );
    await Promise.all(authPromises);

    console.log('发送消息测试...');
    const testDuration = this.config.duration * 1000;
    const startTime = Date.now();
    const messageInterval = 1000 / this.config.messageRate; // 每条消息间隔

    while (Date.now() - startTime < testDuration) {
      const promises = this.clients
        .filter((c) => c.isAuthenticated())
        .map(async (client) => {
          const latency = await client.sendWithLatency(MessageId.HEARTBEAT, {
            timestamp: Date.now(),
          });
          
          if (latency > 0) {
            this.metrics.messagesSent++;
            this.metrics.messagesReceived++;
            this.metrics.latencies.push(latency);
          } else {
            this.metrics.errors++;
          }
        });

      await Promise.race([
        Promise.all(promises),
        new Promise((resolve) => setTimeout(resolve, messageInterval)),
      ]);

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      const rate = (this.metrics.messagesSent / (Date.now() - startTime) * 1000).toFixed(0);
      process.stdout.write(
        `\r时间: ${elapsed}s | 消息: ${this.metrics.messagesSent} | 速率: ${rate} msg/s`,
      );
    }

    console.log('\n消息测试完成');
  }

  private async testRooms(): Promise<void> {
    const roomCount = this.config.roomCount || 10;
    const playersPerRoom = this.config.playersPerRoom || 4;
    const totalClients = roomCount * playersPerRoom;

    console.log(`创建 ${roomCount} 个房间，每个房间 ${playersPerRoom} 个玩家...`);

    // 创建客户端
    this.config.clients = totalClients;
    await this.testConnections();

    // 鉴权
    console.log('\n鉴权客户端...');
    await Promise.all(
      this.clients.map((client, i) => client.authenticate(`token_user_${i}`)),
    );

    // 创建房间和加入
    console.log('\n创建房间并加入...');
    const rooms: string[] = [];

    for (let i = 0; i < roomCount; i++) {
      const roomCreator = this.clients[i * playersPerRoom];
      const roomId = await roomCreator.createRoom('test');
      
      if (roomId) {
        rooms.push(roomId);
        
        // 其他玩家加入房间
        const joinPromises = [];
        for (let j = 1; j < playersPerRoom; j++) {
          const playerIndex = i * playersPerRoom + j;
          joinPromises.push(this.clients[playerIndex].joinRoom(roomId));
        }
        await Promise.all(joinPromises);
      }

      const progress = ((i + 1) / roomCount * 100).toFixed(1);
      process.stdout.write(`\r进度: ${progress}% (${i + 1}/${roomCount} 房间)`);
    }

    console.log(`\n成功创建 ${rooms.length} 个房间`);
  }

  private async testStress(): Promise<void> {
    console.log('压力测试: 综合场景');
    
    // 1. 建立连接
    await this.testConnections();
    
    // 2. 持续发送消息
    console.log('\n执行消息压力测试...');
    await this.testMessages();
    
    // 3. 随机断开重连
    console.log('\n测试断开重连...');
    const reconnectCount = Math.floor(this.config.clients * 0.1);
    for (let i = 0; i < reconnectCount; i++) {
      const randomIndex = Math.floor(Math.random() * this.clients.length);
      this.clients[randomIndex].disconnect();
      
      await new Promise((resolve) => setTimeout(resolve, 100));
      
      await this.clients[randomIndex].connect(this.config.wsUrl);
      await this.clients[randomIndex].authenticate(`token_user_${randomIndex}`);
    }
  }

  private printResults(): void {
    const duration = (this.metrics.endTime - this.metrics.startTime) / 1000;
    
    console.log('\n\n=== 测试结果 ===');
    console.log(`总耗时: ${duration.toFixed(2)}秒`);
    console.log('\n连接统计:');
    console.log(`  成功: ${this.metrics.connectionsSucceeded}`);
    console.log(`  失败: ${this.metrics.connectionsFailed}`);
    console.log(`  成功率: ${((this.metrics.connectionsSucceeded / this.config.clients) * 100).toFixed(2)}%`);

    if (this.metrics.messagesSent > 0) {
      console.log('\n消息统计:');
      console.log(`  发送: ${this.metrics.messagesSent}`);
      console.log(`  接收: ${this.metrics.messagesReceived}`);
      console.log(`  错误: ${this.metrics.errors}`);
      console.log(`  平均速率: ${(this.metrics.messagesSent / duration).toFixed(0)} msg/s`);
    }

    if (this.metrics.latencies.length > 0) {
      const sorted = this.metrics.latencies.sort((a, b) => a - b);
      const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      const p50 = sorted[Math.floor(sorted.length * 0.5)];
      const p95 = sorted[Math.floor(sorted.length * 0.95)];
      const p99 = sorted[Math.floor(sorted.length * 0.99)];
      
      console.log('\n延迟统计 (ms):');
      console.log(`  平均: ${avg.toFixed(2)}`);
      console.log(`  P50: ${p50.toFixed(2)}`);
      console.log(`  P95: ${p95.toFixed(2)}`);
      console.log(`  P99: ${p99.toFixed(2)}`);
      console.log(`  最大: ${sorted[sorted.length - 1].toFixed(2)}`);
    }
  }

  private async cleanup(): Promise<void> {
    console.log('\n清理连接...');
    this.clients.forEach((client) => client.disconnect());
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

// CLI 参数解析
function parseArgs(): TestConfig {
  const args = process.argv.slice(2);
  const config: TestConfig = {
    wsUrl: process.env.WS_URL || 'ws://localhost:3001/ws',
    scenario: 'connections',
    clients: 100,
    duration: 30,
    messageRate: 10,
  };

  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].replace('--', '');
    const value = args[i + 1];

    switch (key) {
      case 'url':
        config.wsUrl = value;
        break;
      case 'scenario':
        config.scenario = value as any;
        break;
      case 'clients':
        config.clients = parseInt(value);
        break;
      case 'duration':
        config.duration = parseInt(value);
        break;
      case 'rate':
        config.messageRate = parseInt(value);
        break;
      case 'rooms':
        config.roomCount = parseInt(value);
        break;
      case 'players':
        config.playersPerRoom = parseInt(value);
        break;
    }
  }

  return config;
}

// 主函数
async function main(): Promise<void> {
  const config = parseArgs();
  const tester = new LoadTester(config);
  
  try {
    await tester.run();
    process.exit(0);
  } catch (error) {
    console.error('\n测试失败:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

export { LoadTester, TestConfig };
