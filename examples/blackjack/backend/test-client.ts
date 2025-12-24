/**
 * 简单的测试客户端 - 使用新的 @gw/client SDK
 * 用于测试 Blackjack 游戏
 */

import { Client, Room } from '@gw/client';
import { BlackjackMessageId, type BlackjackGameState } from './src/types';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';
const TOKEN = process.env.TOKEN || 'player_test123';

class TestClient {
  private client: Client;
  private room: Room<BlackjackGameState> | null = null;

  constructor() {
    this.client = new Client(WS_URL, {
      autoReconnect: true,
      reconnectDelay: 1000,
    });

    // 监听连接状态
    this.client.onStateChange((state) => {
      console.log(`📡 Connection state: ${state}`);
    });
  }

  async connect(): Promise<void> {
    console.log(`🔌 Connecting to ${WS_URL}...`);
    await this.client.auth(TOKEN);
    console.log(`✅ Authenticated as: ${this.client.userId}\n`);
  }

  async joinOrCreateBlackjack(nickname: string): Promise<void> {
    console.log(`🎮 Joining/Creating Blackjack room...`);
    
    this.room = await this.client.joinOrCreate<BlackjackGameState>('blackjack', {
      roomId: 'blackjack-room-1',
      maxPlayers: 4,
      config: { nickname },
    });

    console.log(`✅ Joined room: ${this.room.id}\n`);
    this.setupRoomListeners();
  }

  private setupRoomListeners(): void {
    if (!this.room) return;

    // 状态变化
    this.room.onStateChange((state) => {
      console.log('📊 State updated:', JSON.stringify(state, null, 2));
    });

    // 房间事件
    this.room.onJoin(() => {
      console.log('✅ Successfully joined the room!');
    });

    this.room.onLeave((code) => {
      console.log(`👋 Left room (code: ${code})`);
    });

    this.room.onError((code, message) => {
      console.error(`❌ Error ${code}: ${message}`);
    });

    // 游戏消息
    this.room.onMessage(BlackjackMessageId.BET_RES, (data: any) => {
      console.log('💰 Bet response:', data);
    });

    this.room.onMessage(BlackjackMessageId.STATE, (data: any) => {
      console.log('🎲 Game state:', data);
    });
  }

  async placeBet(amount: number): Promise<void> {
    if (!this.room) {
      console.error('❌ Not in a room');
      return;
    }
    console.log(`💵 Placing bet: $${amount}`);
    this.room.send(BlackjackMessageId.BET, { amount });
  }

  async hit(): Promise<void> {
    if (!this.room) return;
    console.log('🎯 Action: HIT');
    this.room.send(BlackjackMessageId.HIT, {});
  }

  async stand(): Promise<void> {
    if (!this.room) return;
    console.log('✋ Action: STAND');
    this.room.send(BlackjackMessageId.STAND, {});
  }

  async disconnect(): Promise<void> {
    if (this.room) {
      await this.room.leave();
    }
    this.client.disconnect();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// 主测试流程
async function main() {
  const client = new TestClient();

  try {
    // 1. 连接和认证
    await client.connect();

    // 2. 加入房间
    await client.joinOrCreateBlackjack('TestPlayer');

    // 等待一会儿
    await new Promise(resolve => setTimeout(resolve, 2000));

    // 3. 下注
    await client.placeBet(50);
    await new Promise(resolve => setTimeout(resolve, 1000));

    // 4. 玩几轮
    await client.hit();
    await new Promise(resolve => setTimeout(resolve, 1000));

    await client.stand();
    await new Promise(resolve => setTimeout(resolve, 2000));

    // 5. 断开连接
    console.log('\n👋 Disconnecting...');
    await client.disconnect();
    console.log('✅ Done!');

  } catch (error) {
    console.error('❌ Error:', error);
    await client.disconnect();
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

export { TestClient };
