/**
 * Blackjack Game Client using @roomkit/client SDK
 * 
 * A complete example showing how to build a game client using the SDK.
 */

import { Client, Room } from '../src/index';

// Game state interfaces
interface Card {
  suit: string;
  rank: string;
  value: number;
}

interface Player {
  userId: string;
  hand: Card[];
  bet: number;
  balance: number;
  status: 'waiting' | 'playing' | 'busted' | 'standing' | 'blackjack';
}

interface BlackjackState {
  dealer: {
    hand: Card[];
    hiddenCard?: Card;
  };
  players: { [userId: string]: Player };
  currentPlayer?: string;
  gamePhase: 'betting' | 'playing' | 'dealer_turn' | 'finished';
  minBet: number;
  maxBet: number;
}

class BlackjackClient {
  private client: Client;
  private room: Room<BlackjackState> | null = null;
  private playerId: string | null = null;

  constructor(private wsUrl: string) {
    this.client = new Client(wsUrl, {
      autoReconnect: true,
      reconnectDelay: 1000,
    });

    this.client.onStateChange((state) => {
      this.log(`Connection: ${state}`);
    });
  }

  /**
   * Connect and authenticate
   */
  async connect(playerName: string): Promise<void> {
    this.log(`Connecting as ${playerName}...`);
    
    const token = `player_${playerName}_${Date.now()}`;
    await this.client.auth(token);
    
    this.playerId = this.client.userId;
    this.log(`✅ Connected! Player ID: ${this.playerId}`);
  }

  /**
   * Join or create a Blackjack room
   */
  async joinGame(roomId?: string): Promise<void> {
    this.log('Joining Blackjack game...');

    if (roomId) {
      this.room = await this.client.join<BlackjackState>(roomId);
    } else {
      this.room = await this.client.joinOrCreate<BlackjackState>('blackjack', {
        roomId: roomId || `blackjack-${Date.now()}`,
        minBet: 10,
        maxBet: 100,
      });
    }

    this.log(`✅ Joined room: ${this.room.id}`);
    this.setupRoomHandlers();
  }

  /**
   * Set up all room event handlers
   */
  private setupRoomHandlers(): void {
    if (!this.room) return;

    // State changes
    this.room.onStateChange((state) => {
      this.onStateChange(state);
    });

    // Join/Leave
    this.room.onJoin(() => {
      this.log('🎉 Successfully joined the game!');
    });

    this.room.onLeave((code) => {
      this.log(`👋 Left the game (code: ${code})`);
      this.room = null;
    });

    // Errors
    this.room.onError((code, message) => {
      this.error(`Room error ${code}: ${message}`);
    });

    // Game messages
    this.room.onMessage('game_started', () => {
      this.log('🎮 Game started!');
    });

    this.room.onMessage('round_started', (data: any) => {
      this.log(`🎲 New round started! Min bet: ${data.minBet}`);
    });

    this.room.onMessage('bet_placed', (data: any) => {
      this.log(`💰 Bet placed: ${data.amount}`);
    });

    this.room.onMessage('card_dealt', (data: any) => {
      this.log(`🃏 Card dealt: ${this.formatCard(data.card)}`);
    });

    this.room.onMessage('player_busted', (data: any) => {
      this.log(`💥 Player busted: ${data.playerId}`);
    });

    this.room.onMessage('player_blackjack', (data: any) => {
      this.log(`🎰 BLACKJACK! Player: ${data.playerId}`);
    });

    this.room.onMessage('round_ended', (data: any) => {
      this.log(`🏁 Round ended!`);
      this.displayResults(data.results);
    });
  }

  /**
   * Handle state changes
   */
  private onStateChange(state: BlackjackState): void {
    if (!state) return;

    this.log('\n📊 Game State Updated:');
    this.log(`  Phase: ${state.gamePhase}`);
    this.log(`  Current Player: ${state.currentPlayer || 'none'}`);
    
    // Show dealer's hand
    if (state.dealer?.hand?.length > 0) {
      this.log(`  Dealer: ${this.formatHand(state.dealer.hand)}`);
    }

    // Show all players
    Object.entries(state.players || {}).forEach(([id, player]) => {
      const isMe = id === this.playerId;
      const prefix = isMe ? '👤 YOU' : '👥';
      this.log(`  ${prefix} [${id}]: ${this.formatHand(player.hand)} | Bet: $${player.bet} | Balance: $${player.balance}`);
    });

    this.log('');
  }

  /**
   * Place a bet
   */
  async placeBet(amount: number): Promise<void> {
    if (!this.room) throw new Error('Not in a room');
    
    this.log(`Placing bet: $${amount}`);
    this.room.send('place_bet', { amount });
  }

  /**
   * Hit (take another card)
   */
  async hit(): Promise<void> {
    if (!this.room) throw new Error('Not in a room');
    
    this.log('Action: HIT');
    this.room.send('player_action', { action: 'hit' });
  }

  /**
   * Stand (keep current hand)
   */
  async stand(): Promise<void> {
    if (!this.room) throw new Error('Not in a room');
    
    this.log('Action: STAND');
    this.room.send('player_action', { action: 'stand' });
  }

  /**
   * Double down
   */
  async doubleDown(): Promise<void> {
    if (!this.room) throw new Error('Not in a room');
    
    this.log('Action: DOUBLE DOWN');
    this.room.send('player_action', { action: 'double' });
  }

  /**
   * Leave the game
   */
  async leave(): Promise<void> {
    if (this.room) {
      await this.room.leave();
    }
    this.client.disconnect();
  }

  /**
   * Helper: Format a card
   */
  private formatCard(card: Card): string {
    return `${card.rank}${card.suit}`;
  }

  /**
   * Helper: Format a hand of cards
   */
  private formatHand(cards: Card[]): string {
    if (!cards || cards.length === 0) return 'empty';
    
    const cardStr = cards.map(c => this.formatCard(c)).join(' ');
    const total = cards.reduce((sum, c) => sum + c.value, 0);
    return `${cardStr} (${total})`;
  }

  /**
   * Helper: Display round results
   */
  private displayResults(results: any): void {
    this.log('📊 Round Results:');
    Object.entries(results || {}).forEach(([playerId, result]: [string, any]) => {
      const isMe = playerId === this.playerId;
      const prefix = isMe ? '👤 YOU' : '👥';
      this.log(`  ${prefix} [${playerId}]: ${result.outcome} | Won: $${result.winnings || 0}`);
    });
  }

  /**
   * Logging helpers
   */
  private log(message: string): void {
    console.log(`[Blackjack] ${message}`);
  }

  private error(message: string): void {
    console.error(`[Blackjack] ❌ ${message}`);
  }
}

/**
 * Example usage
 */
async function playBlackjack() {
  const client = new BlackjackClient('ws://localhost:27100/ws');

  try {
    // Connect
    await client.connect('Alice');

    // Join game
    await client.joinGame();

    // Wait for game to start
    await delay(1000);

    // Place bet
    await client.placeBet(50);
    await delay(1000);

    // Play a few rounds
    await client.hit();
    await delay(1000);

    await client.stand();
    await delay(2000);

    // Leave
    await client.leave();

  } catch (error) {
    console.error('Game error:', error);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Export for use as module
export { BlackjackClient };

// Run if executed directly
if (require.main === module) {
  playBlackjack().catch(console.error);
}
