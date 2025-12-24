/**
 * 完整的 Blackjack 游戏测试
 * 测试整个游戏流程：连接 -> 认证 -> 加入房间 -> 下注 -> 玩牌
 */

import WebSocket from 'ws';
import { MessageId } from '@gw/core';
import { BlackjackMessageId } from './src/types';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';
const PLAYER_ID = process.env.PLAYER_ID || 'player_alice';

interface ClientMessage {
  msgId: number;
  payload: unknown;
  seq?: number;
}

class BlackjackPlayer {
  private ws: WebSocket | null = null;
  private seq = 0;
  private roomId: string | null = null;
  private userId: string | null = null;
  private gameState: any = null;

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      console.log(`🔌 Connecting to ${WS_URL}...`);
      this.ws = new WebSocket(WS_URL);

      this.ws.on('open', () => {
        console.log('✅ Connected!\n');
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
        console.error('❌ WebSocket error:', err);
        reject(err);
      });

      this.ws.on('close', (code, reason) => {
        console.log(`\n🔌 Disconnected: ${code} - ${reason}`);
      });
    });
  }

  private send(msgId: number, payload: unknown): void {
    const msg: ClientMessage = {
      msgId,
      payload,
      seq: ++this.seq,
    };
    
    // Map message ID to name
    const msgNames: { [key: number]: string } = {
      ...Object.fromEntries(Object.entries(MessageId).filter(([k, v]) => typeof v === 'number').map(([k, v]) => [v, k])),
      [BlackjackMessageId.BET]: 'BET',
      [BlackjackMessageId.BET_RES]: 'BET_RES',
      [BlackjackMessageId.HIT]: 'HIT',
      [BlackjackMessageId.STAND]: 'STAND',
      [BlackjackMessageId.STATE]: 'STATE',
    };
    
    console.log(`📤 [${msgNames[msgId] || msgId}] ${JSON.stringify(payload)}`);
    this.ws?.send(JSON.stringify(msg));
  }

  private handleMessage(msg: any): void {
    // Map message ID to name
    const msgNames: { [key: number]: string } = {
      ...Object.fromEntries(Object.entries(MessageId).filter(([k, v]) => typeof v === 'number').map(([k, v]) => [v, k])),
      [BlackjackMessageId.BET]: 'BET',
      [BlackjackMessageId.BET_RES]: 'BET_RES',
      [BlackjackMessageId.HIT]: 'HIT',
      [BlackjackMessageId.STAND]: 'STAND',
      [BlackjackMessageId.STATE]: 'STATE',
    };
    
    console.log(`📥 [${msgNames[msg.msgId] || msg.msgId}]`);
    
    switch (msg.msgId) {
      case MessageId.AUTH_RES:
        if (msg.payload.success) {
          this.userId = msg.payload.userId;
          console.log(`   ✅ Authenticated as: ${this.userId}\n`);
        } else {
          console.log(`   ❌ Auth failed: ${msg.payload.reason}\n`);
        }
        break;

      case MessageId.JOIN_OR_CREATE_RES:
        if (msg.payload.success) {
          this.roomId = msg.payload.roomInfo.roomId;
          console.log(`   ✅ Joined room: ${this.roomId}`);
          console.log(`   Players: ${msg.payload.roomInfo.playerCount}/${msg.payload.roomInfo.maxPlayers}\n`);
        } else {
          console.log(`   ❌ Join failed: ${msg.payload.reason}\n`);
        }
        break;

      case BlackjackMessageId.STATE:
        this.gameState = msg.payload;
        this.displayGameState();
        this.autoPlay();
        break;

      case BlackjackMessageId.BET_RES:
        if (msg.payload.success) {
          console.log(`   ✅ Bet placed successfully\n`);
        } else {
          console.log(`   ❌ Bet failed: ${msg.payload.error}\n`);
        }
        break;

      default:
        console.log(`   ${JSON.stringify(msg.payload, null, 2)}\n`);
    }
  }

  private displayGameState(): void {
    const state = this.gameState;
    if (!state) return;

    console.log(`\n🎮 Game State: ${state.phase.toUpperCase()}`);
    console.log('━'.repeat(60));

    // Dealer
    if (state.dealer.cards.length > 0) {
      console.log(`👤 Dealer: ${this.formatCards(state.dealer.cards)} (${state.dealer.score})`);
    }

    // Players
    state.players.forEach((player: any, idx: number) => {
      const isCurrentPlayer = idx === state.currentPlayerIndex;
      const marker = isCurrentPlayer ? '👉' : '  ';
      console.log(`${marker} ${player.nickname} [💰 ${player.chips}]`);
      
      if (player.hands && player.hands.length > 0) {
        player.hands.forEach((hand: any, handIdx: number) => {
          const handMarker = handIdx === player.currentHandIndex && isCurrentPlayer ? ' ➤' : '  ';
          const status = hand.status ? ` [${hand.status}]` : '';
          console.log(`  ${handMarker} Hand ${handIdx + 1}: ${this.formatCards(hand.cards)} (${hand.score})${status} Bet: ${hand.bet}`);
        });
      }
    });

    console.log('━'.repeat(60) + '\n');
  }

  private formatCards(cards: any[]): string {
    const suitMap: { [key: string]: string } = {
      'hearts': '♥️',
      'diamonds': '♦️',
      'clubs': '♣️',
      'spades': '♠️'
    };
    
    return cards.map(card => {
      if (card.hidden) return '🂠';
      const suit = suitMap[card.suit] || card.suit;
      return `${card.rank}${suit}`;
    }).join(' ');
  }

  private autoPlay(): void {
    const state = this.gameState;
    if (!state) return;

    const myPlayer = state.players.find((p: any) => p.userId === this.userId);
    if (!myPlayer) return;

    const isMyTurn = state.currentPlayerIndex === state.players.indexOf(myPlayer);

    // Auto-play logic
    setTimeout(() => {
      switch (state.phase) {
        case 'betting':
          // Place a bet
          console.log('💰 Placing bet of 50...\n');
          this.send(BlackjackMessageId.BET, {
            amount: 50
          });
          break;

        case 'playing':
          if (isMyTurn) {
            const currentHand = myPlayer.hands[myPlayer.currentHandIndex];
            if (currentHand && !currentHand.status) {
              // Simple strategy: hit if score < 17, stand otherwise
              if (currentHand.score < 17) {
                console.log('🃏 Hitting...\n');
                this.send(BlackjackMessageId.HIT, {});
              } else {
                console.log('✋ Standing...\n');
                this.send(BlackjackMessageId.STAND, {});
              }
            }
          }
          break;

        case 'finished':
          console.log('🏁 Game finished! Starting new round...\n');
          // Wait a bit then the game should auto-start next round
          break;
      }
    }, 1000);
  }

  async authenticate(): Promise<void> {
    console.log('🔐 Authenticating...');
    this.send(MessageId.AUTH_REQ, {
      token: PLAYER_ID
    });
    await this.wait(1000);
  }

  async joinRoom(roomId: string, nickname: string): Promise<void> {
    console.log(`🚪 Joining room ${roomId}...`);
    this.send(MessageId.JOIN_OR_CREATE_REQ, {
      roomId,
      gameType: 'blackjack',
      maxPlayers: 4,
      config: { nickname }
    });
    await this.wait(1000);
  }

  private wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  disconnect(): void {
    this.ws?.close();
  }
}

// Main execution
async function main() {
  console.log('🎰 Blackjack Game Test\n');
  
  const player = new BlackjackPlayer();
  
  try {
    await player.connect();
    await player.authenticate();
    await player.joinRoom('blackjack-room-1', 'Alice');

    // Keep connection alive
    console.log('🎮 Playing game... (Press Ctrl+C to exit)\n');
    
    // Wait indefinitely
    await new Promise(() => {});
  } catch (error) {
    console.error('Error:', error);
    player.disconnect();
    process.exit(1);
  }
}

// Handle Ctrl+C gracefully
process.on('SIGINT', () => {
  console.log('\n\n👋 Goodbye!');
  process.exit(0);
});

main();
