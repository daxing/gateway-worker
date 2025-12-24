/**
 * 多玩家 Blackjack 测试 - 使用新的 @gw/client SDK
 * 模拟多个玩家同时游戏
 */

import { Client, Room } from '@gw/client';
import { BlackjackMessageId, type BlackjackGameState } from './src/types';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';

interface PlayerConfig {
  nickname: string;
  token: string;
  betAmount: number;
  strategy: 'conservative' | 'aggressive' | 'random';
}

class MultiPlayerTest {
  private players: Array<{
    client: Client;
    room: Room<BlackjackGameState> | null;
    config: PlayerConfig;
  }> = [];

  async createPlayer(config: PlayerConfig): Promise<void> {
    const client = new Client(WS_URL, {
      autoReconnect: true,
      reconnectDelay: 1000,
    });

    client.onStateChange((state) => {
      console.log(`[${config.nickname}] Connection: ${state}`);
    });

    const player = {
      client,
      room: null as Room<BlackjackGameState> | null,
      config,
    };

    this.players.push(player);

    // 连接和认证
    await client.auth(config.token);
    console.log(`✅ [${config.nickname}] Authenticated: ${client.userId}`);

    // 加入房间
    const room = await client.joinOrCreate<BlackjackGameState>('blackjack', {
      roomId: 'blackjack-multiplayer-test',
      maxPlayers: 4,
      config: { nickname: config.nickname },
    });

    player.room = room;
    console.log(`✅ [${config.nickname}] Joined room: ${room.id}`);

    this.setupPlayerListeners(player);
  }

  private setupPlayerListeners(player: typeof this.players[0]): void {
    if (!player.room) return;

    const { nickname } = player.config;

    player.room.onStateChange((state) => {
      // 静默处理状态更新，避免日志过多
    });

    player.room.onJoin(() => {
      console.log(`🎉 [${nickname}] Joined the game!`);
    });

    player.room.onLeave((code) => {
      console.log(`👋 [${nickname}] Left (code: ${code})`);
    });

    player.room.onError((code, message) => {
      console.error(`❌ [${nickname}] Error ${code}: ${message}`);
    });

    player.room.onMessage(BlackjackMessageId.BET_RES, (data: any) => {
      if (data.success) {
        console.log(`💰 [${nickname}] Bet placed: $${data.amount}`);
      }
    });

    player.room.onMessage('round_started', () => {
      console.log(`\n🎰 [${nickname}] New round started`);
      // 自动下注
      this.autoBet(player);
    });

    player.room.onMessage('round_ended', (data: any) => {
      console.log(`🏁 [${nickname}] Round ended`);
      if (data.results && data.results[player.client.userId!]) {
        const result = data.results[player.client.userId!];
        console.log(`📊 [${nickname}] ${result.outcome}: $${result.winnings || 0}`);
      }
    });

    player.room.onMessage('your_turn', () => {
      console.log(`🎯 [${nickname}] My turn!`);
      this.autoPlay(player);
    });

    player.room.onMessage('card_dealt', (data: any) => {
      if (data.userId === player.client.userId) {
        console.log(`🃏 [${nickname}] Got card: ${data.card.rank}${data.card.suit}`);
      }
    });
  }

  private async autoBet(player: typeof this.players[0]): Promise<void> {
    if (!player.room) return;

    await this.sleep(500); // 短暂延迟
    const amount = player.config.betAmount;
    player.room.send(BlackjackMessageId.BET, { amount });
  }

  private async autoPlay(player: typeof this.players[0]): Promise<void> {
    if (!player.room || !player.room.state) return;

    await this.sleep(1000); // 思考时间

    const state = player.room.state;
    const playerState = state.players?.find(p => p.userId === player.client.userId);
    
    if (!playerState || !playerState.hands || playerState.hands.length === 0) {
      player.room.send(BlackjackMessageId.STAND, {});
      return;
    }

    const currentHand = playerState.hands[playerState.currentHandIndex || 0];
    const cards = currentHand?.cards || [];
    const handValue = this.calculateHandValue(cards);
    const strategy = player.config.strategy;

    let action: 'hit' | 'stand';

    switch (strategy) {
      case 'conservative':
        // 保守策略：低于17点要牌
        action = handValue < 17 ? 'hit' : 'stand';
        break;
      case 'aggressive':
        // 激进策略：低于19点要牌
        action = handValue < 19 ? 'hit' : 'stand';
        break;
      case 'random':
        // 随机策略
        action = Math.random() > 0.5 ? 'hit' : 'stand';
        break;
      default:
        action = 'stand';
    }

    console.log(`🎮 [${player.config.nickname}] Hand value: ${handValue}, Action: ${action.toUpperCase()}`);

    if (action === 'hit') {
      player.room.send(BlackjackMessageId.HIT, {});
    } else {
      player.room.send(BlackjackMessageId.STAND, {});
    }
  }

  async disconnectAll(): Promise<void> {
    console.log('\n👋 Disconnecting all players...');
    
    for (const player of this.players) {
      if (player.room) {
        await player.room.leave();
      }
      player.client.disconnect();
    }
    
    console.log('✅ All players disconnected');
  }

  private calculateHandValue(cards: any[]): number {
    if (!cards || cards.length === 0) return 0;
    return cards.reduce((sum, card) => {
      if (card.rank === 'A') return sum + 11;
      if (['J', 'Q', 'K'].includes(card.rank)) return sum + 10;
      return sum + parseInt(card.rank);
    }, 0);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// 主测试流程
async function runMultiPlayerTest() {
  const test = new MultiPlayerTest();

  const playerConfigs: PlayerConfig[] = [
    { nickname: 'Alice', token: 'player_alice', betAmount: 50, strategy: 'conservative' },
    { nickname: 'Bob', token: 'player_bob', betAmount: 30, strategy: 'aggressive' },
    { nickname: 'Charlie', token: 'player_charlie', betAmount: 40, strategy: 'random' },
  ];

  try {
    console.log('🎮 Starting multi-player Blackjack test\n');

    // 创建所有玩家
    for (const config of playerConfigs) {
      await test.createPlayer(config);
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    console.log('\n✅ All players joined!\n');
    console.log('⏳ Playing for 30 seconds...\n');

    // 运行30秒
    await new Promise(resolve => setTimeout(resolve, 30000));

    // 断开连接
    await test.disconnectAll();
    console.log('\n✅ Test completed!');

  } catch (error) {
    console.error('❌ Test error:', error);
    await test.disconnectAll();
    process.exit(1);
  }
}

if (require.main === module) {
  runMultiPlayerTest();
}

export { MultiPlayerTest };
