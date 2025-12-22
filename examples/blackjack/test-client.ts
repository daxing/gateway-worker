/**
 * 简单的 WebSocket 测试客户端
 * 用于测试 Blackjack 游戏
 */

import WebSocket from 'ws';
import { MessageId } from '@gw/core';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';
// Updated to use 'player_' prefix that our custom auth handler accepts
const TOKEN = process.env.TOKEN || 'player_test123';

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
        console.log('✓ Connected!');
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
    console.log(`<-- Received [${msg.msgId}]:`, JSON.stringify(msg.payload, null, 2));

    switch (msg.msgId) {
      case MessageId.AUTH_RES:
        console.log('✓ Authentication successful');
        break;
      case MessageId.JOIN_OR_CREATE_RES:
        const payload = msg.payload as { roomId?: string };
        if (payload.roomId) {
          this.roomId = payload.roomId;
          console.log(`✓ Joined/Created room: ${this.roomId}`);
        }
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

    console.log(`--> Sending [${msgId}]:`, JSON.stringify(payload));
    this.ws.send(JSON.stringify(msg));
  }

  async auth(): Promise<void> {
    this.send(MessageId.AUTH_REQ, { token: TOKEN });
    await this.sleep(1000);  // Wait longer for auth response
  }

  async joinOrCreateBlackjack(nickname: string): Promise<void> {
    this.send(MessageId.JOIN_OR_CREATE_REQ, {
      roomId: 'blackjack-room-1',  // Required: room identifier
      gameType: 'blackjack',
      maxPlayers: 4,
      config: { nickname },
    });
    await this.sleep(2000);  // Wait longer for room creation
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

    console.log('\n=== Test 2: Join or Create Blackjack Room ===');
    await client.joinOrCreateBlackjack('Player1');

    console.log('\n=== Waiting for messages... ===');
    await new Promise(resolve => setTimeout(resolve, 3000));

    console.log('\n=== All tests completed ===');
  } catch (error) {
    console.error('Test failed:', error);
  } finally {
    client.close();
  }
}

main();
