/**
 * 简单的 WebSocket 测试客户端
 * 用于测试 Gateway-Worker 架构
 * 
 * 使用方式:
 *   npx ts-node scripts/test-client.ts
 */

import WebSocket from 'ws';
import { MessageId } from '../packages/shared/src';

const WS_URL = process.env.WS_URL || 'ws://localhost:3001';
const TOKEN = process.env.TOKEN || 'user_test123';

interface ClientMessage {
  msgId: number;
  payload: unknown;
  seq?: number;
}

class TestClient {
  private ws: WebSocket | null = null;
  private seq = 0;
  private roomId: string | null = null;

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      console.log(`Connecting to ${WS_URL}...`);
      this.ws = new WebSocket(WS_URL);

      this.ws.on('open', () => {
        console.log('Connected!');
        resolve();
      });

      this.ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString());
          this.handleMessage(msg);
        } catch (e) {
          console.log('Raw message:', data.toString());
        }
      });

      this.ws.on('error', (err) => {
        console.error('WebSocket error:', err);
        reject(err);
      });

      this.ws.on('close', (code, reason) => {
        console.log(`Disconnected: ${code} - ${reason}`);
      });
    });
  }

  private handleMessage(msg: ClientMessage): void {
    console.log(`\n<-- Received [${msg.msgId}]:`, JSON.stringify(msg.payload, null, 2));

    switch (msg.msgId) {
      case MessageId.AUTH_RES:
        console.log('✓ Authentication successful');
        break;
      case MessageId.CREATE_ROOM_RES:
        const createPayload = msg.payload as { roomId?: string };
        if (createPayload.roomId) {
          this.roomId = createPayload.roomId;
          console.log(`✓ Room created: ${this.roomId}`);
        }
        break;
      case MessageId.JOIN_ROOM_RES:
        console.log('✓ Joined room');
        break;
      case MessageId.STATE_FULL:
        console.log('✓ Received room state');
        break;
      case MessageId.PLAYER_JOINED:
        console.log('✓ Player joined');
        break;
      case MessageId.CHAT_BROADCAST:
        console.log('✓ Chat message received');
        break;
      case MessageId.ERROR:
        console.error('✗ Error:', msg.payload);
        break;
    }
  }

  send(msgId: number, payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.error('Not connected');
      return;
    }

    const msg: ClientMessage = {
      msgId,
      payload,
      seq: ++this.seq,
    };

    console.log(`\n--> Sending [${msgId}]:`, JSON.stringify(payload));
    this.ws.send(JSON.stringify(msg));
  }

  async auth(): Promise<void> {
    this.send(MessageId.AUTH_REQ, { token: TOKEN });
    await this.sleep(500);
  }

  async createRoom(gameType = 'echo'): Promise<void> {
    this.send(MessageId.CREATE_ROOM_REQ, {
      gameType,
      maxPlayers: 10,
      config: {},
    });
    await this.sleep(500);
  }

  async joinRoom(roomId: string): Promise<void> {
    this.send(MessageId.JOIN_ROOM_REQ, { roomId });
    await this.sleep(500);
  }

  async chat(message: string): Promise<void> {
    this.send(MessageId.CHAT_MESSAGE, { message });
    await this.sleep(300);
  }

  async leaveRoom(): Promise<void> {
    if (this.roomId) {
      this.send(MessageId.LEAVE_ROOM_REQ, { roomId: this.roomId });
      await this.sleep(500);
    }
  }

  close(): void {
    if (this.ws) {
      this.ws.close();
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

async function main() {
  const client = new TestClient();

  try {
    await client.connect();

    console.log('\n=== Test 1: Authentication ===');
    await client.auth();

    console.log('\n=== Test 2: Create Room ===');
    await client.createRoom('echo');

    console.log('\n=== Test 3: Send Chat ===');
    await client.chat('Hello, World!');
    await client.chat('Testing the echo room...');

    console.log('\n=== Test 4: Leave Room ===');
    await client.leaveRoom();

    console.log('\n=== All tests completed ===');
  } catch (error) {
    console.error('Test failed:', error);
  } finally {
    client.close();
  }
}

main();
