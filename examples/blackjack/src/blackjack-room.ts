/**
 * Blackjack Room Implementation
 * 
 * A complete 21-point (Blackjack) game room demonstrating
 * how to extend GameRoom for custom game logic.
 */

import { GameRoom, ClientProxy } from '@gw/worker';
import { MessageId } from '@gw/core';
import {
  Card,
  Suit,
  Rank,
  GamePhase,
  PlayerStatus,
  BlackjackPlayer,
  PlayerHand,
  Dealer,
  BlackjackGameState,
  PlayerSettlement,
  SettlementResult,
  BlackjackMessageId,
} from './types';

export class BlackjackRoom extends GameRoom {
  // Game state
  private phase: GamePhase = 'waiting';
  private gamePlayers: Map<string, BlackjackPlayer> = new Map();
  private dealer: Dealer = { cards: [], score: 0, isSoft: false };
  private currentPlayerIndex = -1;
  private deck: Card[] = [];
  
  // Configuration
  private minBet = 10;
  private maxBet = 1000;
  private initialChips = 1000;
  private minPlayers = 1;
  private maxWaitTime = 30000;
  private turnTimeout = 20000;
  
  // Timers
  private phaseTimer: NodeJS.Timeout | null = null;
  private turnTimer: NodeJS.Timeout | null = null;

  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log(`[BlackjackRoom] Room ${this.roomId} created`);
    
    if (options.minBet) this.minBet = options.minBet as number;
    if (options.maxBet) this.maxBet = options.maxBet as number;
    if (options.initialChips) this.initialChips = options.initialChips as number;
    
    this.status = 'waiting';
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    const nickname = (options.nickname as string) || `Player_${client.userId.slice(-4)}`;
    const seatIndex = this.gamePlayers.size;
    
    const player: BlackjackPlayer = {
      userId: client.userId,
      nickname,
      chips: this.initialChips,
      hands: [],
      currentHandIndex: 0,
      seatIndex,
    };
    
    this.gamePlayers.set(client.userId, player);
    console.log(`[BlackjackRoom] ${nickname} joined room ${this.roomId}`);
    
    await client.send(BlackjackMessageId.STATE, this.getClientState());
    
    await this.broadcast(MessageId.PLAYER_JOINED, {
      userId: client.userId,
      nickname,
      seatIndex,
      chips: this.initialChips,
    }, client.userId);
    
    if (this.gamePlayers.size >= this.minPlayers && this.phase === 'waiting') {
      this.startBettingCountdown();
    }
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    const player = this.gamePlayers.get(client.userId);
    if (player) {
      console.log(`[BlackjackRoom] ${player.nickname} left: ${reason}`);
      this.gamePlayers.delete(client.userId);
      
      await this.broadcast(MessageId.PLAYER_LEFT, {
        userId: client.userId,
        nickname: player.nickname,
        reason,
      });
      
      if (this.phase === 'playing') {
        const playerOrder = this.getPlayerOrder();
        if (playerOrder[this.currentPlayerIndex]?.userId === client.userId) {
          await this.nextPlayer();
        }
      }
    }
  }

  async onMessage(client: ClientProxy, msgId: number, payload: unknown): Promise<void> {
    const player = this.gamePlayers.get(client.userId);
    if (!player) return;
    
    switch (msgId) {
      case BlackjackMessageId.BET:
        await this.handleBet(client, player, payload as { amount: number });
        break;
      case BlackjackMessageId.HIT:
        await this.handleHit(client, player);
        break;
      case BlackjackMessageId.STAND:
        await this.handleStand(client, player);
        break;
      case BlackjackMessageId.DOUBLE:
        await this.handleDouble(client, player);
        break;
    }
  }

  async onDispose(): Promise<void> {
    this.clearTimers();
    console.log(`[BlackjackRoom] Room ${this.roomId} disposed`);
  }

  // ============ Game Logic ============

  private startBettingCountdown(): void {
    this.phase = 'betting';
    this.broadcast(BlackjackMessageId.STATE, this.getClientState());
    
    this.phaseTimer = setTimeout(async () => {
      await this.startDealing();
    }, this.maxWaitTime);
  }

  private async handleBet(
    client: ClientProxy, 
    player: BlackjackPlayer, 
    payload: { amount: number }
  ): Promise<void> {
    if (this.phase !== 'betting') {
      await client.send(BlackjackMessageId.BET_RES, { success: false, error: 'NOT_BETTING_PHASE' });
      return;
    }
    
    const { amount } = payload;
    
    if (amount < this.minBet || amount > this.maxBet) {
      await client.send(BlackjackMessageId.BET_RES, { success: false, error: 'INVALID_BET_AMOUNT' });
      return;
    }
    
    if (amount > player.chips) {
      await client.send(BlackjackMessageId.BET_RES, { success: false, error: 'INSUFFICIENT_CHIPS' });
      return;
    }
    
    player.hands = [{ cards: [], score: 0, isSoft: false, bet: amount, status: 'betting' }];
    player.chips -= amount;
    
    await client.send(BlackjackMessageId.BET_RES, { success: true, chips: player.chips });
    await this.broadcast(BlackjackMessageId.STATE, this.getClientState());
    
    if (this.allPlayersBet()) {
      this.clearTimers();
      await this.startDealing();
    }
  }

  private allPlayersBet(): boolean {
    for (const player of this.gamePlayers.values()) {
      if (player.hands.length === 0 || player.hands[0].bet === 0) {
        return false;
      }
    }
    return true;
  }

  private async startDealing(): Promise<void> {
    this.phase = 'dealing';
    this.deck = this.createDeck(6);
    this.shuffleDeck();
    this.dealer = { cards: [], score: 0, isSoft: false };
    
    const playerOrder = this.getPlayerOrder();
    
    // First round
    for (const player of playerOrder) {
      if (player.hands.length > 0) {
        player.hands[0].cards.push(this.drawCard());
      }
    }
    this.dealer.cards.push(this.drawCard());
    
    // Second round
    for (const player of playerOrder) {
      if (player.hands.length > 0) {
        player.hands[0].cards.push(this.drawCard());
        this.updateHandScore(player.hands[0]);
        player.hands[0].status = player.hands[0].score === 21 ? 'blackjack' : 'playing';
      }
    }
    
    const dealerSecondCard = this.drawCard();
    dealerSecondCard.hidden = true;
    this.dealer.cards.push(dealerSecondCard);
    this.updateDealerScore();
    
    await this.broadcast(BlackjackMessageId.DEAL, {
      players: playerOrder.map(p => ({ userId: p.userId, cards: p.hands[0]?.cards || [] })),
      dealer: { cards: this.dealer.cards.map(c => c.hidden ? { ...c, rank: '?' as Rank, suit: '?' as Suit } : c) },
    });
    
    this.phase = 'playing';
    this.currentPlayerIndex = 0;
    await this.startPlayerTurn();
  }

  private async startPlayerTurn(): Promise<void> {
    const playerOrder = this.getPlayerOrder();
    
    while (this.currentPlayerIndex < playerOrder.length) {
      const player = playerOrder[this.currentPlayerIndex];
      const hand = player.hands[player.currentHandIndex];
      if (hand && hand.status === 'playing') break;
      this.currentPlayerIndex++;
    }
    
    if (this.currentPlayerIndex >= playerOrder.length) {
      await this.dealerTurn();
      return;
    }
    
    const player = playerOrder[this.currentPlayerIndex];
    const hand = player.hands[player.currentHandIndex];
    
    const availableActions: string[] = ['hit', 'stand'];
    if (hand.cards.length === 2 && player.chips >= hand.bet) {
      availableActions.push('double');
    }
    
    await this.broadcast(BlackjackMessageId.TURN, {
      userId: player.userId,
      timeLimit: this.turnTimeout / 1000,
      availableActions,
    });
    
    this.turnTimer = setTimeout(async () => {
      const client = this.players.get(player.userId);
      if (client) await this.handleStand(client, player);
    }, this.turnTimeout);
  }

  private async handleHit(client: ClientProxy, player: BlackjackPlayer): Promise<void> {
    if (!this.isPlayerTurn(player)) return;
    this.clearTurnTimer();
    
    const hand = player.hands[player.currentHandIndex];
    hand.cards.push(this.drawCard());
    this.updateHandScore(hand);
    
    await this.broadcast(BlackjackMessageId.CARD, {
      userId: player.userId,
      card: hand.cards[hand.cards.length - 1],
      score: hand.score,
      isSoft: hand.isSoft,
      isBusted: hand.score > 21,
    });
    
    if (hand.score > 21) {
      hand.status = 'busted';
      await this.nextPlayer();
    } else if (hand.score === 21) {
      hand.status = 'standing';
      await this.nextPlayer();
    } else {
      await this.startPlayerTurn();
    }
  }

  private async handleStand(client: ClientProxy, player: BlackjackPlayer): Promise<void> {
    if (!this.isPlayerTurn(player)) return;
    this.clearTurnTimer();
    
    player.hands[player.currentHandIndex].status = 'standing';
    await this.nextPlayer();
  }

  private async handleDouble(client: ClientProxy, player: BlackjackPlayer): Promise<void> {
    if (!this.isPlayerTurn(player)) return;
    
    const hand = player.hands[player.currentHandIndex];
    if (hand.cards.length !== 2 || player.chips < hand.bet) return;
    
    this.clearTurnTimer();
    
    player.chips -= hand.bet;
    hand.bet *= 2;
    
    hand.cards.push(this.drawCard());
    this.updateHandScore(hand);
    
    await this.broadcast(BlackjackMessageId.CARD, {
      userId: player.userId,
      card: hand.cards[hand.cards.length - 1],
      score: hand.score,
      isSoft: hand.isSoft,
      isBusted: hand.score > 21,
    });
    
    hand.status = hand.score > 21 ? 'busted' : 'standing';
    await this.nextPlayer();
  }

  private async nextPlayer(): Promise<void> {
    this.currentPlayerIndex++;
    await this.startPlayerTurn();
  }

  private async dealerTurn(): Promise<void> {
    this.phase = 'dealer-turn';
    
    this.dealer.cards[1].hidden = false;
    this.updateDealerScore();
    
    await this.broadcast(BlackjackMessageId.CARD, {
      userId: 'dealer',
      card: this.dealer.cards[1],
      score: this.dealer.score,
      isSoft: this.dealer.isSoft,
      isBusted: false,
    });
    
    while (this.dealer.score < 17 || (this.dealer.score === 17 && this.dealer.isSoft)) {
      await this.delay(1000);
      
      const card = this.drawCard();
      this.dealer.cards.push(card);
      this.updateDealerScore();
      
      await this.broadcast(BlackjackMessageId.CARD, {
        userId: 'dealer',
        card,
        score: this.dealer.score,
        isSoft: this.dealer.isSoft,
        isBusted: this.dealer.score > 21,
      });
      
      if (this.dealer.score > 21) break;
    }
    
    await this.settle();
  }

  private async settle(): Promise<void> {
    this.phase = 'settling';
    const settlements: PlayerSettlement[] = [];
    
    for (const player of this.gamePlayers.values()) {
      for (const hand of player.hands) {
        let result: SettlementResult;
        let winAmount = 0;
        
        if (hand.status === 'busted') {
          result = 'lose';
        } else if (this.dealer.score > 21) {
          result = hand.status === 'blackjack' ? 'blackjack' : 'win';
          winAmount = hand.status === 'blackjack' ? hand.bet * 2.5 : hand.bet * 2;
        } else if (hand.status === 'blackjack' && this.dealer.score !== 21) {
          result = 'blackjack';
          winAmount = hand.bet * 2.5;
        } else if (hand.score > this.dealer.score) {
          result = 'win';
          winAmount = hand.bet * 2;
        } else if (hand.score === this.dealer.score) {
          result = 'push';
          winAmount = hand.bet;
        } else {
          result = 'lose';
        }
        
        player.chips += winAmount;
        hand.status = 'finished';
        
        settlements.push({
          userId: player.userId,
          result,
          betAmount: hand.bet,
          winAmount: winAmount - hand.bet,
          finalChips: player.chips,
        });
      }
    }
    
    await this.broadcast(BlackjackMessageId.RESULT, {
      dealer: { cards: this.dealer.cards, score: this.dealer.score },
      settlements,
    });
    
    this.phase = 'finished';
    
    setTimeout(async () => {
      await this.resetGame();
    }, 3000);
  }

  private async resetGame(): Promise<void> {
    for (const player of this.gamePlayers.values()) {
      player.hands = [];
      player.currentHandIndex = 0;
    }
    
    this.dealer = { cards: [], score: 0, isSoft: false };
    this.currentPlayerIndex = -1;
    
    if (this.gamePlayers.size >= this.minPlayers) {
      this.startBettingCountdown();
    } else {
      this.phase = 'waiting';
      await this.broadcast(BlackjackMessageId.STATE, this.getClientState());
    }
  }

  // ============ Helpers ============

  private createDeck(numDecks: number): Card[] {
    const suits: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
    const ranks: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const deck: Card[] = [];
    
    for (let i = 0; i < numDecks; i++) {
      for (const suit of suits) {
        for (const rank of ranks) {
          deck.push({ suit, rank });
        }
      }
    }
    return deck;
  }

  private shuffleDeck(): void {
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
  }

  private drawCard(): Card {
    if (this.deck.length === 0) {
      this.deck = this.createDeck(6);
      this.shuffleDeck();
    }
    return this.deck.pop()!;
  }

  private getCardValue(card: Card): number[] {
    if (card.rank === 'A') return [1, 11];
    if (['J', 'Q', 'K'].includes(card.rank)) return [10];
    return [parseInt(card.rank)];
  }

  private updateHandScore(hand: PlayerHand): void {
    let score = 0;
    let aces = 0;
    
    for (const card of hand.cards) {
      const values = this.getCardValue(card);
      if (values.length === 2) {
        aces++;
        score += 11;
      } else {
        score += values[0];
      }
    }
    
    while (score > 21 && aces > 0) {
      score -= 10;
      aces--;
    }
    
    hand.score = score;
    hand.isSoft = aces > 0;
  }

  private updateDealerScore(): void {
    let score = 0;
    let aces = 0;
    
    for (const card of this.dealer.cards) {
      if (card.hidden) continue;
      const values = this.getCardValue(card);
      if (values.length === 2) {
        aces++;
        score += 11;
      } else {
        score += values[0];
      }
    }
    
    while (score > 21 && aces > 0) {
      score -= 10;
      aces--;
    }
    
    this.dealer.score = score;
    this.dealer.isSoft = aces > 0;
  }

  private getPlayerOrder(): BlackjackPlayer[] {
    return Array.from(this.gamePlayers.values()).sort((a, b) => a.seatIndex - b.seatIndex);
  }

  private isPlayerTurn(player: BlackjackPlayer): boolean {
    const playerOrder = this.getPlayerOrder();
    return this.phase === 'playing' && 
           this.currentPlayerIndex >= 0 && 
           playerOrder[this.currentPlayerIndex]?.userId === player.userId;
  }

  private getClientState(): BlackjackGameState {
    return {
      phase: this.phase,
      players: Array.from(this.gamePlayers.values()),
      dealer: {
        ...this.dealer,
        cards: this.dealer.cards.map(c => c.hidden ? { ...c, rank: '?' as Rank, suit: '?' as Suit } : c),
      },
      currentPlayerIndex: this.currentPlayerIndex,
      minBet: this.minBet,
      maxBet: this.maxBet,
    };
  }

  private clearTimers(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    this.clearTurnTimer();
  }

  private clearTurnTimer(): void {
    if (this.turnTimer) {
      clearTimeout(this.turnTimer);
      this.turnTimer = null;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
