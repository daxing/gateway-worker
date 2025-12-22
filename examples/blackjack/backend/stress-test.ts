/**
 * 压力测试脚本
 * 测试 Gateway-Worker 系统的并发连接和消息处理能力
 */

import WebSocket from 'ws';
import { MessageId } from '@gw/core';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';

// 测试配置
const CONFIG = {
  // 并发连接数
  CONCURRENT_CONNECTIONS: parseInt(process.env.CONNECTIONS || '100'),
  // 每个连接发送的消息数
  MESSAGES_PER_CONNECTION: parseInt(process.env.MESSAGES || '10'),
  // 连接建立间隔（毫秒）
  CONNECTION_INTERVAL: parseInt(process.env.INTERVAL || '10'),
  // 测试超时时间（秒）
  TIMEOUT: parseInt(process.env.TIMEOUT || '60'),
};

interface TestResult {
  totalConnections: number;
  successfulConnections: number;
  failedConnections: number;
  totalMessages: number;
  successfulMessages: number;
  failedMessages: number;
  totalAuthAttempts: number;
  successfulAuths: number;
  failedAuths: number;
  totalRoomJoins: number;
  successfulRoomJoins: number;
  failedRoomJoins: number;
  avgConnectionTime: number;
  avgAuthTime: number;
  avgRoomJoinTime: number;
  minLatency: number;
  maxLatency: number;
  avgLatency: number;
  duration: number;
  messagesPerSecond: number;
}

class StressTestClient {
  private ws: WebSocket | null = null;
  private seq = 0;
  private clientId: number;
  private connected = false;
  private authenticated = false;
  private inRoom = false;
  private pendingResponses = new Map<number, { resolve: Function; reject: Function; startTime: number }>();
  
  public connectionTime = 0;
  public authTime = 0;
  public roomJoinTime = 0;
  public latencies: number[] = [];
  public errors: string[] = [];

  constructor(clientId: number) {
    this.clientId = clientId;
  }

  async connect(): Promise<void> {
    const startTime = Date.now();
    
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Connection timeout'));
      }, 10000);

      try {
        this.ws = new WebSocket(WS_URL);

        this.ws.on('open', () => {
          clearTimeout(timeout);
          this.connected = true;
          this.connectionTime = Date.now() - startTime;
          resolve();
        });

        this.ws.on('message', (data) => {
          try {
            const msg = JSON.parse(data.toString());
            this.handleMessage(msg);
          } catch (e) {
            // Ignore parse errors
          }
        });

        this.ws.on('error', (err) => {
          clearTimeout(timeout);
          this.errors.push(`Connection error: ${err.message}`);
          reject(err);
        });

        this.ws.on('close', () => {
          this.connected = false;
        });
      } catch (err) {
        clearTimeout(timeout);
        reject(err);
      }
    });
  }

  private handleMessage(msg: { msgId: number; payload: unknown; seq?: number }) {
    // 尝试用 seq 匹配
    if (msg.seq) {
      const pending = this.pendingResponses.get(msg.seq);
      if (pending) {
        const latency = Date.now() - pending.startTime;
        this.latencies.push(latency);
        pending.resolve(msg);
        this.pendingResponses.delete(msg.seq);
        return;
      }
    }
    
    // 如果没有 seq，用 msgId 匹配（针对 AUTH_RES, JOIN_OR_CREATE_RES 等）
    const expectedResponses: Record<number, number> = {
      [MessageId.AUTH_RES]: MessageId.AUTH_REQ,
      [MessageId.JOIN_OR_CREATE_RES]: MessageId.JOIN_OR_CREATE_REQ,
      [MessageId.HEARTBEAT_ACK]: MessageId.HEARTBEAT,
    };
    
    const requestMsgId = expectedResponses[msg.msgId];
    if (requestMsgId) {
      // 找到第一个匹配的 pending 请求
      for (const [seq, pending] of this.pendingResponses.entries()) {
        const latency = Date.now() - pending.startTime;
        this.latencies.push(latency);
        pending.resolve(msg);
        this.pendingResponses.delete(seq);
        break;
      }
    }
  }

  private send(msgId: number, payload: unknown): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Not connected'));
        return;
      }

      const seq = ++this.seq;
      const startTime = Date.now();
      
      const timeout = setTimeout(() => {
        this.pendingResponses.delete(seq);
        reject(new Error('Response timeout'));
      }, 5000);

      this.pendingResponses.set(seq, {
        resolve: (msg: any) => {
          clearTimeout(timeout);
          resolve(msg);
        },
        reject: (err: any) => {
          clearTimeout(timeout);
          reject(err);
        },
        startTime,
      });

      this.ws.send(JSON.stringify({ msgId, payload, seq }));
    });
  }

  async authenticate(): Promise<boolean> {
    const startTime = Date.now();
    try {
      const token = `player_stress_${this.clientId}`;
      const response = await this.send(MessageId.AUTH_REQ, { token });
      this.authTime = Date.now() - startTime;
      
      if (response.payload?.success) {
        this.authenticated = true;
        return true;
      }
      this.errors.push(`Auth failed: ${response.payload?.error}`);
      return false;
    } catch (err: any) {
      this.authTime = Date.now() - startTime;
      this.errors.push(`Auth error: ${err.message}`);
      return false;
    }
  }

  async joinRoom(): Promise<boolean> {
    const startTime = Date.now();
    try {
      // 每10个用户一个房间
      const roomId = `stress-room-${Math.floor(this.clientId / 10)}`;
      const response = await this.send(MessageId.JOIN_OR_CREATE_REQ, {
        roomId,
        gameType: 'blackjack',
        maxPlayers: 10,
        config: { nickname: `StressPlayer${this.clientId}` },
      });
      this.roomJoinTime = Date.now() - startTime;
      
      if (response.payload?.success) {
        this.inRoom = true;
        return true;
      }
      this.errors.push(`Join failed: ${response.payload?.error}`);
      return false;
    } catch (err: any) {
      this.roomJoinTime = Date.now() - startTime;
      this.errors.push(`Join error: ${err.message}`);
      return false;
    }
  }

  async sendGameMessage(): Promise<boolean> {
    try {
      // 发送心跳消息来测试吞吐量（游戏消息格式各游戏不同）
      await this.send(MessageId.HEARTBEAT, {});
      return true;
    } catch (err: any) {
      this.errors.push(`Game message error: ${err.message}`);
      return false;
    }
  }

  close() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

async function runStressTest(): Promise<TestResult> {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  🔥 Gateway-Worker 压力测试                                  ║
╠════════════════════════════════════════════════════════════╣
║  目标地址:     ${WS_URL.padEnd(40)}║
║  并发连接数:   ${String(CONFIG.CONCURRENT_CONNECTIONS).padEnd(40)}║
║  每连接消息数: ${String(CONFIG.MESSAGES_PER_CONNECTION).padEnd(40)}║
║  连接间隔:     ${(CONFIG.CONNECTION_INTERVAL + 'ms').padEnd(40)}║
╚════════════════════════════════════════════════════════════╝
  `);

  const clients: StressTestClient[] = [];
  const result: TestResult = {
    totalConnections: CONFIG.CONCURRENT_CONNECTIONS,
    successfulConnections: 0,
    failedConnections: 0,
    totalMessages: 0,
    successfulMessages: 0,
    failedMessages: 0,
    totalAuthAttempts: 0,
    successfulAuths: 0,
    failedAuths: 0,
    totalRoomJoins: 0,
    successfulRoomJoins: 0,
    failedRoomJoins: 0,
    avgConnectionTime: 0,
    avgAuthTime: 0,
    avgRoomJoinTime: 0,
    minLatency: Infinity,
    maxLatency: 0,
    avgLatency: 0,
    duration: 0,
    messagesPerSecond: 0,
  };

  const startTime = Date.now();
  
  // 阶段1: 建立连接
  console.log('\n📡 阶段1: 建立连接...');
  const connectionPromises: Promise<void>[] = [];
  
  for (let i = 0; i < CONFIG.CONCURRENT_CONNECTIONS; i++) {
    const client = new StressTestClient(i);
    clients.push(client);
    
    connectionPromises.push(
      client.connect()
        .then(() => {
          result.successfulConnections++;
          if (result.successfulConnections % 20 === 0) {
            process.stdout.write(`\r   已连接: ${result.successfulConnections}/${CONFIG.CONCURRENT_CONNECTIONS}`);
          }
        })
        .catch(() => {
          result.failedConnections++;
        })
    );
    
    // 间隔建立连接，避免瞬间压力过大
    if (CONFIG.CONNECTION_INTERVAL > 0) {
      await new Promise(r => setTimeout(r, CONFIG.CONNECTION_INTERVAL));
    }
  }
  
  await Promise.all(connectionPromises);
  console.log(`\n   ✓ 连接完成: ${result.successfulConnections} 成功, ${result.failedConnections} 失败`);

  // 阶段2: 认证
  console.log('\n🔐 阶段2: 认证...');
  const connectedClients = clients.filter(c => c.connectionTime > 0);
  
  const authPromises = connectedClients.map(async (client, i) => {
    result.totalAuthAttempts++;
    const success = await client.authenticate();
    if (success) {
      result.successfulAuths++;
    } else {
      result.failedAuths++;
    }
    if ((i + 1) % 20 === 0) {
      process.stdout.write(`\r   已认证: ${result.successfulAuths}/${result.totalAuthAttempts}`);
    }
  });
  
  await Promise.all(authPromises);
  console.log(`\n   ✓ 认证完成: ${result.successfulAuths} 成功, ${result.failedAuths} 失败`);

  // 阶段3: 加入房间（顺序进行，避免并发创建同一房间导致超时）
  console.log('\n🚪 阶段3: 加入房间...');
  const authenticatedClients = connectedClients.filter(c => c.authTime > 0);
  
  // 按房间分组，每个房间顺序加入
  const roomGroups = new Map<number, StressTestClient[]>();
  authenticatedClients.forEach(client => {
    const roomGroup = Math.floor(client['clientId'] / 10);
    if (!roomGroups.has(roomGroup)) {
      roomGroups.set(roomGroup, []);
    }
    roomGroups.get(roomGroup)!.push(client);
  });
  
  // 每个房间组顺序处理
  for (const [roomNum, clients] of roomGroups) {
    for (const client of clients) {
      result.totalRoomJoins++;
      const success = await client.joinRoom();
      if (success) {
        result.successfulRoomJoins++;
      } else {
        result.failedRoomJoins++;
      }
      process.stdout.write(`\r   已加入: ${result.successfulRoomJoins}/${result.totalRoomJoins}`);
      // 小延迟避免并发问题
      await new Promise(r => setTimeout(r, 50));
    }
  }
  console.log(`\n   ✓ 房间加入完成: ${result.successfulRoomJoins} 成功, ${result.failedRoomJoins} 失败`);

  // 阶段4: 发送消息
  console.log('\n💬 阶段4: 发送游戏消息...');
  const inRoomClients = connectedClients.filter(c => c.roomJoinTime > 0);
  
  for (let round = 0; round < CONFIG.MESSAGES_PER_CONNECTION; round++) {
    const messagePromises = inRoomClients.map(async (client) => {
      result.totalMessages++;
      const success = await client.sendGameMessage();
      if (success) {
        result.successfulMessages++;
      } else {
        result.failedMessages++;
      }
    });
    
    await Promise.all(messagePromises);
    process.stdout.write(`\r   进度: ${round + 1}/${CONFIG.MESSAGES_PER_CONNECTION} 轮, 消息: ${result.successfulMessages}/${result.totalMessages}`);
  }
  console.log(`\n   ✓ 消息发送完成: ${result.successfulMessages} 成功, ${result.failedMessages} 失败`);

  // 计算统计数据
  result.duration = Date.now() - startTime;
  
  const connectionTimes = clients.filter(c => c.connectionTime > 0).map(c => c.connectionTime);
  const authTimes = clients.filter(c => c.authTime > 0).map(c => c.authTime);
  const roomJoinTimes = clients.filter(c => c.roomJoinTime > 0).map(c => c.roomJoinTime);
  const allLatencies = clients.flatMap(c => c.latencies);
  
  if (connectionTimes.length > 0) {
    result.avgConnectionTime = connectionTimes.reduce((a, b) => a + b, 0) / connectionTimes.length;
  }
  if (authTimes.length > 0) {
    result.avgAuthTime = authTimes.reduce((a, b) => a + b, 0) / authTimes.length;
  }
  if (roomJoinTimes.length > 0) {
    result.avgRoomJoinTime = roomJoinTimes.reduce((a, b) => a + b, 0) / roomJoinTimes.length;
  }
  if (allLatencies.length > 0) {
    result.minLatency = Math.min(...allLatencies);
    result.maxLatency = Math.max(...allLatencies);
    result.avgLatency = allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length;
  }
  
  result.messagesPerSecond = (result.successfulMessages / result.duration) * 1000;

  // 清理
  console.log('\n🧹 清理连接...');
  clients.forEach(c => c.close());
  
  // 收集错误
  const allErrors = clients.flatMap(c => c.errors);
  if (allErrors.length > 0) {
    console.log('\n⚠️  错误摘要 (前10条):');
    const errorCounts = new Map<string, number>();
    allErrors.forEach(e => errorCounts.set(e, (errorCounts.get(e) || 0) + 1));
    Array.from(errorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .forEach(([error, count]) => console.log(`   - ${error} (x${count})`));
  }

  return result;
}

function printResults(result: TestResult) {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  📊 测试结果                                                 ║
╠════════════════════════════════════════════════════════════╣
║  总耗时:           ${(result.duration / 1000).toFixed(2).padStart(8)}s                          ║
║  消息吞吐量:       ${result.messagesPerSecond.toFixed(2).padStart(8)} msg/s                     ║
╠════════════════════════════════════════════════════════════╣
║  连接统计:                                                   ║
║    成功: ${String(result.successfulConnections).padStart(6)} / ${String(result.totalConnections).padEnd(6)} (${((result.successfulConnections / result.totalConnections) * 100).toFixed(1).padStart(5)}%)              ║
║    平均连接时间: ${result.avgConnectionTime.toFixed(2).padStart(8)}ms                          ║
╠════════════════════════════════════════════════════════════╣
║  认证统计:                                                   ║
║    成功: ${String(result.successfulAuths).padStart(6)} / ${String(result.totalAuthAttempts).padEnd(6)} (${((result.successfulAuths / Math.max(result.totalAuthAttempts, 1)) * 100).toFixed(1).padStart(5)}%)              ║
║    平均认证时间: ${result.avgAuthTime.toFixed(2).padStart(8)}ms                          ║
╠════════════════════════════════════════════════════════════╣
║  房间加入统计:                                               ║
║    成功: ${String(result.successfulRoomJoins).padStart(6)} / ${String(result.totalRoomJoins).padEnd(6)} (${((result.successfulRoomJoins / Math.max(result.totalRoomJoins, 1)) * 100).toFixed(1).padStart(5)}%)              ║
║    平均加入时间: ${result.avgRoomJoinTime.toFixed(2).padStart(8)}ms                          ║
╠════════════════════════════════════════════════════════════╣
║  消息统计:                                                   ║
║    成功: ${String(result.successfulMessages).padStart(6)} / ${String(result.totalMessages).padEnd(6)} (${((result.successfulMessages / Math.max(result.totalMessages, 1)) * 100).toFixed(1).padStart(5)}%)              ║
╠════════════════════════════════════════════════════════════╣
║  延迟统计:                                                   ║
║    最小: ${result.minLatency === Infinity ? 'N/A'.padStart(8) : (result.minLatency.toFixed(2) + 'ms').padStart(8)}                                   ║
║    最大: ${result.maxLatency === 0 ? 'N/A'.padStart(8) : (result.maxLatency.toFixed(2) + 'ms').padStart(8)}                                   ║
║    平均: ${result.avgLatency === 0 ? 'N/A'.padStart(8) : (result.avgLatency.toFixed(2) + 'ms').padStart(8)}                                   ║
╚════════════════════════════════════════════════════════════╝
  `);
}

async function main() {
  try {
    const result = await runStressTest();
    printResults(result);
    
    // 判断测试是否通过
    const successRate = result.successfulConnections / result.totalConnections;
    if (successRate < 0.9) {
      console.log('❌ 测试失败: 连接成功率低于 90%');
      process.exit(1);
    }
    
    console.log('✅ 压力测试完成!');
  } catch (err) {
    console.error('测试失败:', err);
    process.exit(1);
  }
}

main();
