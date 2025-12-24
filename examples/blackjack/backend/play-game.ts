/**
 * 完整的 Blackjack 游戏测试 - 使用新的 @gw/client SDK
 * 测试整个游戏流程：连接 -> 认证 -> 加入房间 -> 下注 -> 玩牌
 */

import { Client, Room } from '@gw/client';
import { BlackjackMessageId, type BlackjackGameState, type Card } from './src/types';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';
const PLAYER_ID = process.env.PLAYER_ID || 'player_alice';

class BlackjackPlayer {
  private client: Client;
  private room: Room<BlackjackGameState> | null = null;
  private playerNickname: string;

  constructor(nickname: string) {
    this.playerNickname = nickname;
    this.client = new Client(WS_URL, {
      autoReconnect: true,
      reconnectDelay: 1000,
    });

    this.client.onStateChange((state) => {
      console.log(`📡 Connection: ${state}`);
    });
  }

  async connect(): Promise<void> {
    console.log(`🔌 Connecting as ${this.playerNickname}...`);
    await this.client.auth(PLAYER_ID);
    console.log(`✅ Authenticated! User ID: ${this.client.userId}\n`);
  }

  async joinBlackjack(): Promise<void> {
    console.log('🎮 Joining Blackjack game...');
    
    this.room = await this.client.joinOrCreate<BlackjackGameState>('blackjack', {
      roomId: 'blackjack-room-1',
      maxPlayers: 4,
      config: { nickname: this.playerNickname },
    });

    console.log(`✅ Joined room: ${this.room.id}\n`);
    this.setupRoomListeners();
  }

  private setupRoomListeners(): void {
    if (!this.room) return;

    // 状态变化
    this.room.onStateChange((state) => {
      this.displayGameState(state);
    });

    // 房间事件
    this.room.onJoin(() => {
      console.log('🎉 Successfully joined the game!\n');
    });

    this.room.onLeave((code) => {
      console.log(`\n👋 Left game (code: ${code})`);
    });

    this.room.onError((code, message) => {
      console.error(`❌ Error ${code}: ${message}`);
    });

    // Blackjack 消息
    this.room.onMessage(BlackjackMessageId.BET_RES, (data: any) => {
      if (data.success) {
        console.log(`💰 Bet placed: $${data.amount}`);
      } else {
        console.log(`❌ Bet failed: ${data.error}`);
      }
    });

    this.room.onMessage(BlackjackMessageId.STATE, (data: any) => {
      console.log('🎲 Game state update received');
    });

    this.room.onMessage('player_joined', (data: any) => {
      console.log(`👤 Player joined: ${data.nickname || data.userId}`);
    });

    this.room.onMessage('player_left', (data: any) => {
      console.log(`👤 Player left: ${data.userId}`);
    });

    this.room.onMessage('round_started', () => {
      console.log('\n🎰 ===== NEW ROUND STARTED =====');
    });

    this.room.onMessage('round_ended', (data: any) => {
      console.log('\n🏁 ===== ROUND ENDED =====');
      this.displayResults(data.results);
    });

    this.room.onMessage('card_dealt', (data: any) => {
      console.log(`🃏 Card dealt: ${this.formatCard(data.card)}`);
    });

    this.room.onMessage('player_busted', (data: any) => {
      console.log(`💥 Player busted: ${data.userId}`);
    });

    this.room.onMessage('player_blackjack', (data: any) => {
      console.log(`🎰 BLACKJACK! Player: ${data.userId}`);
    });
  }

  private displayGameState(state: BlackjackGameState): void {
    if (!state) return;

    console.log('\n' + '='.repeat(60));
    console.log('📊 GAME STATE');
    console.log('='.repeat(60));
    
    // 庄家手牌
    if (state.dealer?.cards) {
      const dealerTotal = this.calculateHandValue(state.dealer.cards);
      console.log(`🎩 Dealer: ${this.formatHand(state.dealer.cards)} (${dealerTotal})`);
    }

    // 玩家手牌
    if (state.players) {
      state.players.forEach((player) => {
        const isMe = player.userId === this.client.userId;
        const prefix = isMe ? '👤 YOU' : '👥';
        const hand = player.hands?.[0]?.cards || [];
        const total = this.calculateHandValue(hand);
        console.log(
          `${prefix} [${player.nickname || player.userId}]: ${this.formatHand(hand)} (${total}) | ` +
          `Chips: $${player.chips || 0}`
        );
      });
    }

    console.log('='.repeat(60) + '\n');
  }

  private displayResults(results: any): void {
    console.log('\n📊 RESULTS:');
    Object.entries(results || {}).forEach(([userId, result]: [string, any]) => {
      const isMe = userId === this.client.userId;
      const prefix = isMe ? '👤 YOU' : '👥';
      const outcome = result.outcome || 'unknown';
      const winnings = result.winnings || 0;
      console.log(`${prefix} [${userId}]: ${outcome.toUpperCase()} | Won: $${winnings}`);
    });
    console.log('');
  }

  private formatCard(card: Card): string {
    if (!card) return '??';
    return `${card.rank}${card.suit}`;
  }

  private formatHand(cards: Card[]): string {
    if (!cards || cards.length === 0) return 'empty';
    return cards.map(c => this.formatCard(c)).join(' ');
  }

  private calculateHandValue(cards: Card[]): number {
    if (!cards || cards.length === 0) return 0;
    // 计算牌值（这里需要根据实际游戏逻辑计算）
    return cards.reduce((sum, card) => {
      if (card.rank === 'A') return sum + 11;
      if (['J', 'Q', 'K'].includes(card.rank)) return sum + 10;
      return sum + parseInt(card.rank);
    }, 0);
  }

  async placeBet(amount: number): Promise<void> {
    if (!this.room) {
      console.error('❌ Not in a room');
      return;
    }
    console.log(`\n💵 Placing bet: $${amount}`);
    this.room.send(BlackjackMessageId.BET, { amount });
  }

  async hit(): Promise<void> {
    if (!this.room) return;
    console.log('\n🎯 Action: HIT');
    this.room.send(BlackjackMessageId.HIT, {});
  }

  async stand(): Promise<void> {
    if (!this.room) return;
    console.log('\n✋ Action: STAND');
    this.room.send(BlackjackMessageId.STAND, {});
  }

  async double(): Promise<void> {
    if (!this.room) return;
    console.log('\n💰 Action: DOUBLE DOWN');
    this.room.send(BlackjackMessageId.DOUBLE, {});
  }

  async leaveGame(): Promise<void> {
    if (this.room) {
      await this.room.leave();
    }
    this.client.disconnect();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// 主游戏流程
async function playGame() {
  const playerName = process.argv[2] || 'Alice';
  const player = new BlackjackPlayer(playerName);

  try {
    // 1. 连接
    await player.connect();

    // 2. 加入游戏
    await player.joinBlackjack();

    // 3. 等待其他玩家
    console.log('⏳ Waiting for game to start...\n');
    await new Promise(resolve => setTimeout(resolve, 3000));

    // 4. 下注
    await player.placeBet(50);
    await new Promise(resolve => setTimeout(resolve, 2000));

    // 5. 玩牌
    console.log('🎮 Playing...\n');
    await player.hit();
    await new Promise(resolve => setTimeout(resolve, 2000));

    await player.stand();
    await new Promise(resolve => setTimeout(resolve, 3000));

    // 6. 离开
    console.log('\n👋 Leaving game...');
    await player.leaveGame();
    console.log('✅ Game finished!');

  } catch (error) {
    console.error('❌ Game error:', error);
    await player.leaveGame();
    process.exit(1);
  }
}

// 运行游戏
if (require.main === module) {
  playGame();
}

export { BlackjackPlayer };
