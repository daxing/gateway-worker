/// <reference types="jest" />
/**
 * Gateway-Worker 端到端集成测试
 * 测试完整的消息流：Client -> Gateway -> Redis -> Worker -> Redis -> Gateway -> Client
 */
import * as dotenv from 'dotenv';
import * as path from 'path';

// 加载根目录的 .env 文件
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import WebSocket from 'ws';
import Redis from 'ioredis';
import { GatewayModule } from '../../src/gateway.module';
import { MessageId } from '@roomkit/core';

// 模拟Worker服务
class MockWorkerService {
  private redisClient: Redis;
  private redisSub: Redis;
  private workerId: string;

  constructor(workerId: string) {
    this.workerId = workerId;
    this.redisClient = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '16379'),
      password: process.env.REDIS_PASSWORD,
    });
    this.redisSub = this.redisClient.duplicate();
  }

  async start(): Promise<void> {
    // 注册Worker
    await this.redisClient.hset(
      `gf:worker:${this.workerId}`,
      'status',
      'active',
      'connectedAt',
      Date.now().toString(),
    );

    // 订阅Worker的RPC通道
    await this.redisSub.subscribe(`gf:rpc:worker:${this.workerId}`);
    this.redisSub.on('message', this.handleMessage.bind(this));
  }

  private async handleMessage(channel: string, message: string): Promise<void> {
    try {
      const msg = JSON.parse(message);
      
      switch (msg.type) {
        case 'auth':
          await this.handleAuth(msg);
          break;
        case 'create-room':
          await this.handleCreateRoom(msg);
          break;
        case 'join-room':
          await this.handleJoinRoom(msg);
          break;
        case 'client-message':
          await this.handleClientMessage(msg);
          break;
      }
    } catch (error) {
      console.error('MockWorker error:', error);
    }
  }

  private async handleAuth(msg: any): Promise<void> {
    const { gatewayId, connectionId, payload } = msg;
    
    // 模拟token验证
    const isValid = payload.token && payload.token.startsWith('token_');
    const userId = isValid ? payload.token.replace('token_', 'user_') : null;

    const response = {
      type: 'auth-response',
      workerId: this.workerId,
      requestId: msg.requestId,
      connectionId,
      success: isValid,
      userId,
      error: isValid ? undefined : 'INVALID_TOKEN',
      timestamp: Date.now(),
    };

    await this.redisClient.publish(
      `gf:rpc:gateway:${gatewayId}`,
      JSON.stringify(response),
    );
  }

  private async handleCreateRoom(msg: any): Promise<void> {
    const { gatewayId, connectionId, payload } = msg;
    const roomId = payload.roomId || `room_${Date.now()}`;

    // 注册房间到Worker的映射
    await this.redisClient.set(`gf:room:${roomId}:worker`, this.workerId);

    const response = {
      type: 'client-response',
      workerId: this.workerId,
      connectionId,
      msgId: MessageId.CREATE_ROOM_RES,
      payload: {
        success: true,
        roomId,
        workerId: this.workerId,
      },
      timestamp: Date.now(),
    };

    await this.redisClient.publish(
      `gf:rpc:gateway:${gatewayId}`,
      JSON.stringify(response),
    );
  }

  private async handleJoinRoom(msg: any): Promise<void> {
    const { gatewayId, connectionId, userId, payload } = msg;
    const { roomId } = payload;

    // 验证房间是否存在
    const workerId = await this.redisClient.get(`gf:room:${roomId}:worker`);
    if (!workerId) {
      const errorResponse = {
        type: 'client-response',
        workerId: this.workerId,
        connectionId,
        msgId: MessageId.ERROR,
        payload: {
          error: 'ROOM_NOT_FOUND',
          message: 'Room does not exist',
        },
        timestamp: Date.now(),
      };
      await this.redisClient.publish(
        `gf:rpc:gateway:${gatewayId}`,
        JSON.stringify(errorResponse),
      );
      return;
    }

    // 添加成员到房间
    await this.redisClient.hset(
      `gf:room:${roomId}:members`,
      userId,
      JSON.stringify({ gatewayId, connectionId, joinedAt: Date.now() }),
    );

    // 发送加入成功响应
    const response = {
      type: 'client-response',
      workerId: this.workerId,
      connectionId,
      msgId: MessageId.JOIN_ROOM_RES,
      payload: {
        success: true,
        roomId,
        players: await this.getRoomPlayers(roomId),
      },
      timestamp: Date.now(),
    };

    await this.redisClient.publish(
      `gf:rpc:gateway:${gatewayId}`,
      JSON.stringify(response),
    );

    // 广播玩家加入消息
    const broadcastMsg = {
      type: 'room-broadcast',
      workerId: this.workerId,
      roomId,
      msgId: MessageId.PLAYER_JOINED,
      payload: {
        userId,
        timestamp: Date.now(),
      },
      excludeUserId: userId,
      timestamp: Date.now(),
    };

    await this.redisClient.publish('gf:broadcast', JSON.stringify(broadcastMsg));
  }

  private async handleClientMessage(msg: any): Promise<void> {
    const { gatewayId, connectionId, msgId, payload } = msg;

    // 简单回显消息
    const response = {
      type: 'client-response',
      workerId: this.workerId,
      connectionId,
      msgId: msgId + 1, // 响应ID = 请求ID + 1
      payload: {
        echo: payload,
        serverTime: Date.now(),
      },
      timestamp: Date.now(),
    };

    await this.redisClient.publish(
      `gf:rpc:gateway:${gatewayId}`,
      JSON.stringify(response),
    );
  }

  private async getRoomPlayers(roomId: string): Promise<any[]> {
    const members = await this.redisClient.hgetall(`gf:room:${roomId}:members`);
    return Object.entries(members).map(([userId, data]) => ({
      userId,
      ...JSON.parse(data),
    }));
  }

  async stop(): Promise<void> {
    await this.redisSub.unsubscribe();
    await this.redisSub.quit();
    await this.redisClient.del(`gf:worker:${this.workerId}`);
    await this.redisClient.quit();
  }
}

// 测试客户端
class TestClient {
  private ws: WebSocket | null = null;
  private messages: any[] = [];
  private messageResolvers = new Map<number, (msg: any) => void>();

  async connect(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(url);

      this.ws.on('open', () => resolve());
      this.ws.on('error', reject);
      this.ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        this.messages.push(msg);
        
        const resolver = this.messageResolvers.get(msg.msgId);
        if (resolver) {
          resolver(msg);
          this.messageResolvers.delete(msg.msgId);
        }
      });
    });
  }

  send(msgId: number, payload: any): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket not connected');
    }
    this.ws.send(JSON.stringify({ msgId, payload }));
  }

  async sendAndWait(msgId: number, payload: any, expectedResMsgId: number, timeout = 5000): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.messageResolvers.delete(expectedResMsgId);
        reject(new Error(`Timeout waiting for message ${expectedResMsgId}`));
      }, timeout);

      this.messageResolvers.set(expectedResMsgId, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });

      this.send(msgId, payload);
    });
  }

  getMessages(): any[] {
    return this.messages;
  }

  clearMessages(): void {
    this.messages = [];
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

describe('Gateway-Worker E2E Tests', () => {
  let app: INestApplication;
  let mockWorker: MockWorkerService;
  let redis: Redis;
  const workerId = 'worker-e2e-test';
  const gatewayUrl = 'ws://localhost:3001/ws';

  beforeAll(async () => {
    // 创建Gateway应用
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [GatewayModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.listen(3001);

    // 创建Redis客户端
    redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
    });

    // 启动模拟Worker
    mockWorker = new MockWorkerService(workerId);
    await mockWorker.start();

    // 等待服务初始化
    await new Promise((resolve) => setTimeout(resolve, 1000));
  });

  afterAll(async () => {
    await mockWorker.stop();
    await redis.quit();
    await app.close();
  });

  beforeEach(async () => {
    // 清理测试数据
    const keys = await redis.keys('gf:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    // 重新注册Worker
    await redis.hset(
      `gf:worker:${workerId}`,
      'status',
      'active',
      'connectedAt',
      Date.now().toString(),
    );
  });

  describe('鉴权流程', () => {
    it('应该成功完成鉴权', async () => {
      const client = new TestClient();
      await client.connect(gatewayUrl);

      const authRes = await client.sendAndWait(
        MessageId.AUTH_REQ,
        { token: 'token_test123' },
        MessageId.AUTH_RES,
      );

      expect(authRes.payload.success).toBe(true);
      expect(authRes.payload.userId).toBe('user_test123');

      client.disconnect();
    });

    it('应该拒绝无效token', async () => {
      const client = new TestClient();
      await client.connect(gatewayUrl);

      const authRes = await client.sendAndWait(
        MessageId.AUTH_REQ,
        { token: 'invalid' },
        MessageId.AUTH_RES,
      );

      expect(authRes.payload.success).toBe(false);
      expect(authRes.payload.error).toBe('INVALID_TOKEN');

      client.disconnect();
    });
  });

  describe('房间管理', () => {
    it('应该成功创建房间', async () => {
      const client = new TestClient();
      await client.connect(gatewayUrl);

      // 先鉴权
      await client.sendAndWait(
        MessageId.AUTH_REQ,
        { token: 'token_test123' },
        MessageId.AUTH_RES,
      );

      // 创建房间
      const createRes = await client.sendAndWait(
        MessageId.CREATE_ROOM_REQ,
        { gameType: 'test', maxPlayers: 4 },
        MessageId.CREATE_ROOM_RES,
      );

      expect(createRes.payload.success).toBe(true);
      expect(createRes.payload.roomId).toBeDefined();
      expect(createRes.payload.workerId).toBe(workerId);

      client.disconnect();
    });

    it('应该成功加入房间', async () => {
      const client1 = new TestClient();
      const client2 = new TestClient();

      await client1.connect(gatewayUrl);
      await client2.connect(gatewayUrl);

      // Client1 鉴权并创建房间
      await client1.sendAndWait(
        MessageId.AUTH_REQ,
        { token: 'token_user1' },
        MessageId.AUTH_RES,
      );

      const createRes = await client1.sendAndWait(
        MessageId.CREATE_ROOM_REQ,
        { roomId: 'test-room-123', gameType: 'test', maxPlayers: 4 },
        MessageId.CREATE_ROOM_RES,
      );

      const roomId = createRes.payload.roomId;

      // Client2 鉴权并加入房间
      await client2.sendAndWait(
        MessageId.AUTH_REQ,
        { token: 'token_user2' },
        MessageId.AUTH_RES,
      );

      client1.clearMessages();
      client2.clearMessages();

      const joinRes = await client2.sendAndWait(
        MessageId.JOIN_ROOM_REQ,
        { roomId },
        MessageId.JOIN_ROOM_RES,
      );

      expect(joinRes.payload.success).toBe(true);
      expect(joinRes.payload.roomId).toBe(roomId);

      // 等待广播消息
      await new Promise((resolve) => setTimeout(resolve, 500));

      // Client1 应该收到玩家加入的广播
      const client1Messages = client1.getMessages();
      const joinBroadcast = client1Messages.find(
        (msg) => msg.msgId === MessageId.PLAYER_JOINED,
      );
      expect(joinBroadcast).toBeDefined();
      expect(joinBroadcast.payload.userId).toBe('user_user2');

      client1.disconnect();
      client2.disconnect();
    });
  });

  describe('消息路由', () => {
    it('应该正确转发并响应客户端消息', async () => {
      const client = new TestClient();
      await client.connect(gatewayUrl);

      // 鉴权
      await client.sendAndWait(
        MessageId.AUTH_REQ,
        { token: 'token_test123' },
        MessageId.AUTH_RES,
      );

      // 创建房间
      await client.sendAndWait(
        MessageId.CREATE_ROOM_REQ,
        { gameType: 'test', maxPlayers: 4 },
        MessageId.CREATE_ROOM_RES,
      );

      // 发送自定义消息
      const customMsgId = 3001;
      const customPayload = { action: 'test', data: 'hello' };

      const response = await client.sendAndWait(
        customMsgId,
        customPayload,
        customMsgId + 1,
      );

      expect(response.payload.echo).toEqual(customPayload);
      expect(response.payload.serverTime).toBeDefined();

      client.disconnect();
    });
  });

  describe('心跳机制', () => {
    it('应该正确响应心跳', async () => {
      const client = new TestClient();
      await client.connect(gatewayUrl);

      const timestamp = Date.now();
      const heartbeatRes = await client.sendAndWait(
        MessageId.HEARTBEAT,
        { timestamp },
        MessageId.HEARTBEAT_ACK,
      );

      expect(heartbeatRes.payload.timestamp).toBe(timestamp);
      expect(heartbeatRes.payload.serverTime).toBeDefined();

      client.disconnect();
    });
  });

  describe('并发场景', () => {
    it('应该处理多个客户端同时连接', async () => {
      const clients: TestClient[] = [];
      const clientCount = 10;

      // 创建并连接多个客户端
      for (let i = 0; i < clientCount; i++) {
        const client = new TestClient();
        await client.connect(gatewayUrl);
        clients.push(client);
      }

      // 所有客户端同时鉴权
      const authPromises = clients.map((client, i) =>
        client.sendAndWait(
          MessageId.AUTH_REQ,
          { token: `token_user${i}` },
          MessageId.AUTH_RES,
        ),
      );

      const authResults = await Promise.all(authPromises);
      
      authResults.forEach((res, i) => {
        expect(res.payload.success).toBe(true);
        expect(res.payload.userId).toBe(`user_user${i}`);
      });

      // 清理
      clients.forEach((client) => client.disconnect());
    });
  });
});
