/**
 * Blackjack Room with @gw/state integration
 * 演示如何使用 @gw/state 进行状态同步
 */

import { GameRoom, ClientProxy } from '@gw/worker';
import { MessageId } from '@gw/core';
import { BlackjackState, PlayerState, Card, PlayerHand } from './blackjack-state';
import { BlackjackMessageId } from './types';

export class BlackjackRoomWithState extends GameRoom<BlackjackState> {
  private deck: Card[] = [];
  
  constructor(
    roomId: string,
    gameType: string,
    maxPlayers: number,
    config: Record<string, unknown> = {},
  ) {
    super(roomId, gameType, maxPlayers, config);
    // 创建状态实例（会自动开始追踪）
    this.state = new BlackjackState();
    this.state.minBet = 10;
    this.state.maxBet = 500;
  }
  
  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log('[Blackjack] Room created with options:', options);
    
    this.initializeDeck();
    this.state!.phase = 'waiting';
    this.state!.round = 0;
    
    // 设置定时同步（每50ms发送增量更新）
    this.setStateSyncInterval(50);
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    console.log('[Blackjack] Player joined:', client.userId, options);
    
    // 创建玩家状态
    const player = new PlayerState();
    player.id = client.userId;
    player.name = (options.name as string) || `Player${this.players.size}`;
    player.chips = 1000;
    player.status = 'waiting';
    player.isConnected = true;
    
    // 添加到状态（自动追踪）
    this.state!.players.set(client.userId, player);
    
    // 发送完整状态给新玩家（使用 GameRoom 的方法）
    await this.sendFullState(client.userId);
    
    // 检查是否可以开始游戏
    if (this.players.size >= 1 && this.state!.phase === 'waiting') {
      this.startBettingPhase();
    }
  }
  
  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log('[Blackjack] Player left:', client.userId, reason);
    
    // 标记玩家断线
    const player = this.state!.players.get(client.userId);
    if (player) {
      player.isConnected = false;
    }
    
    // 如果所有玩家都断线，重置游戏
    const hasConnected = Array.from(this.state!.players.values()).some(p => p.isConnected);
    if (!hasConnected) {
      this.state!.phase = 'waiting';
      this.state!.round = 0;
    }
  }
  
  async onMessage(client: ClientProxy, msgId: number, payload: any): Promise<void> {
    console.log('[BlackjackRoom] onMessage:', { userId: client.userId, msgId, payload });
    
    const player = this.state!.players.get(client.userId);
    if (!player) {
      console.log('[BlackjackRoom] Player not found:', client.userId);
      return;
    }
    
    switch (msgId) {
      case BlackjackMessageId.GET_STATE:
        // 客户端请求完整状态，发送全量状态
        console.log('[BlackjackRoom] Client requested state:', client.userId);
        this.sendFullState(client.userId);
        break;
      case BlackjackMessageId.BET:
        console.log('[BlackjackRoom] Processing BET:', payload.amount);
        this.handlePlaceBet(client.userId, player, payload.amount);
        break;
      case BlackjackMessageId.HIT:
        this.handleHit(client.userId, player);
        break;
      case BlackjackMessageId.STAND:
        this.handleStand(client.userId, player);
        break;
      case BlackjackMessageId.DOUBLE:
        this.handleDouble(client.userId, player);
        break;
      case BlackjackMessageId.SPLIT:
        this.handleSplit(client.userId, player);
        break;
      default:
        console.log('[BlackjackRoom] Unknown message ID:', msgId);
    }
  }
  
  async onDispose(): Promise<void> {
    console.log('[Blackjack] Room disposing:', this.roomId);
    // 清理资源
    this.deck = [];
  }
  
  /**
   * 开始下注阶段
   */
  private startBettingPhase() {
    this.state!.phase = 'betting';
    this.state!.round++;
    this.state!.betTimer = 30;
    
    // 重置所有玩家
    this.state!.players.forEach(player => {
      player.status = 'waiting';
      player.bet = 0;
      player.hands = [];
      player.isReady = false;
    });
    
    // 重置庄家
    this.state!.dealer.cards = [];
    this.state!.dealer.total = 0;
    this.state!.dealer.busted = false;
    
    console.log('[Blackjack] Betting phase started, round', this.state!.round);
  }
  
  /**
   * 处理下注
   */
  private handlePlaceBet(sessionId: string, player: PlayerState, amount: number) {
    if (this.state!.phase !== 'betting') {
      this.sendError(sessionId, 'Not in betting phase');
      return;
    }
    
    if (amount < this.state!.minBet || amount > this.state!.maxBet) {
      this.sendError(sessionId, `Bet must be between ${this.state!.minBet} and ${this.state!.maxBet}`);
      return;
    }
    
    if (amount > player.chips) {
      this.sendError(sessionId, 'Insufficient chips');
      return;
    }
    
    // 设置下注（自动追踪变化）
    player.bet = amount;
    player.chips -= amount;
    player.isReady = true;
    player.status = 'ready';
    
    // 检查是否所有玩家都已下注
    const allReady = Array.from(this.state!.players.values())
      .filter(p => p.isConnected)
      .every(p => p.isReady);
    
    if (allReady) {
      this.startDealingPhase();
    }
  }
  
  /**
   * 发牌阶段
   */
  private startDealingPhase() {
    this.state!.phase = 'dealing';
    
    // 给每个玩家发两张牌
    this.state!.players.forEach(player => {
      if (!player.isConnected) return;
      
      const hand = new PlayerHand();
      hand.cards = [this.drawCard(), this.drawCard()];
      hand.total = this.calculateTotal(hand.cards);
      hand.blackjack = hand.total === 21;
      player.hands = [hand];
      player.status = 'playing';
    });
    
    // 给庄家发两张牌（第二张隐藏）
    this.state!.dealer.cards = [this.drawCard(), this.drawCard()];
    this.state!.dealer.total = this.calculateTotal([this.state!.dealer.cards[0]]);
    this.state!.dealer.hiddenCardIndex = 1;
    
    // 开始玩家操作阶段
    this.startPlayingPhase();
  }
  
  /**
   * 玩家操作阶段
   */
  private startPlayingPhase() {
    this.state!.phase = 'playing';
    
    // 找到第一个需要操作的玩家
    const activePlayers = Array.from(this.state!.players.values())
      .filter(p => p.isConnected && p.status === 'playing');
    
    if (activePlayers.length > 0) {
      this.state!.currentPlayerId = activePlayers[0].id;
      this.state!.actionTimer = 30;
    } else {
      this.startDealerTurn();
    }
  }
  
  /**
   * 处理要牌
   */
  private handleHit(sessionId: string, player: PlayerState) {
    if (this.state!.phase !== 'playing' || this.state!.currentPlayerId !== sessionId) {
      return;
    }
    
    const hand = player.hands[player.currentHandIndex];
    hand.cards.push(this.drawCard());
    hand.total = this.calculateTotal(hand.cards);
    
    if (hand.total > 21) {
      hand.busted = true;
      player.status = 'busted';
      this.nextPlayer();
    }
  }
  
  /**
   * 处理停牌
   */
  private handleStand(sessionId: string, player: PlayerState) {
    if (this.state!.phase !== 'playing' || this.state!.currentPlayerId !== sessionId) {
      return;
    }
    
    player.status = 'stood';
    this.nextPlayer();
  }
  
  /**
   * 处理加倍
   */
  private handleDouble(sessionId: string, player: PlayerState) {
    if (this.state!.phase !== 'playing' || this.state!.currentPlayerId !== sessionId) {
      return;
    }
    
    const hand = player.hands[player.currentHandIndex];
    if (hand.cards.length !== 2) return;
    
    // 加倍下注
    player.chips -= player.bet;
    player.bet *= 2;
    
    // 发一张牌
    hand.cards.push(this.drawCard());
    hand.total = this.calculateTotal(hand.cards);
    
    if (hand.total > 21) {
      hand.busted = true;
      player.status = 'busted';
    } else {
      player.status = 'stood';
    }
    
    this.nextPlayer();
  }
  
  /**
   * 处理分牌
   */
  private handleSplit(sessionId: string, player: PlayerState) {
    // 简化实现，暂不支持分牌
    this.sendError(sessionId, 'Split not supported yet');
  }
  
  /**
   * 下一个玩家
   */
  private nextPlayer() {
    const playerIds = Array.from(this.state!.players.keys())
      .filter(id => {
        const p = this.state!.players.get(id)!;
        return p.isConnected && (p.status === 'playing');
      });
    
    const currentIndex = playerIds.indexOf(this.state!.currentPlayerId);
    
    if (currentIndex < playerIds.length - 1) {
      this.state!.currentPlayerId = playerIds[currentIndex + 1];
      this.state!.actionTimer = 30;
    } else {
      this.startDealerTurn();
    }
  }
  
  /**
   * 庄家回合
   */
  private startDealerTurn() {
    this.state!.phase = 'dealer-turn';
    
    // 翻开隐藏牌
    this.state!.dealer.total = this.calculateTotal(this.state!.dealer.cards);
    this.state!.dealer.hiddenCardIndex = -1;
    
    // 庄家必须在17点以下要牌
    while (this.state!.dealer.total < 17) {
      this.state!.dealer.cards.push(this.drawCard());
      this.state!.dealer.total = this.calculateTotal(this.state!.dealer.cards);
    }
    
    if (this.state!.dealer.total > 21) {
      this.state!.dealer.busted = true;
    }
    
    // 结算
    setTimeout(() => this.payout(), 2000);
  }
  
  /**
   * 结算
   */
  private payout() {
    this.state!.phase = 'payout';
    
    const dealerTotal = this.state!.dealer.total;
    const dealerBusted = this.state!.dealer.busted;
    
    this.state!.players.forEach(player => {
      if (!player.isConnected || player.hands.length === 0) return;
      
      const hand = player.hands[0];
      const playerTotal = hand.total;
      const playerBusted = hand.busted;
      const playerBlackjack = hand.blackjack;
      
      if (playerBusted) {
        player.status = 'lost';
      } else if (playerBlackjack && this.state!.dealer.cards.length !== 2) {
        player.status = 'won';
        player.chips += player.bet * 2.5; // Blackjack pays 3:2
      } else if (dealerBusted || playerTotal > dealerTotal) {
        player.status = 'won';
        player.chips += player.bet * 2;
      } else if (playerTotal === dealerTotal) {
        player.status = 'push';
        player.chips += player.bet;
      } else {
        player.status = 'lost';
      }
    });
    
    // 5秒后开始新一轮
    setTimeout(() => {
      if (this.players.size > 0) {
        this.startBettingPhase();
      }
    }, 5000);
  }
  
  /**
   * 初始化牌堆
   */
  private initializeDeck() {
    this.deck = [];
    const suits = ['♠', '♥', '♦', '♣'];
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    
    for (const suit of suits) {
      for (const rank of ranks) {
        const card = new Card();
        card.suit = suit;
        card.rank = rank;
        card.value = rank === 'A' ? 11 : (rank === 'J' || rank === 'Q' || rank === 'K' ? 10 : parseInt(rank));
        this.deck.push(card);
      }
    }
    
    // 洗牌
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    
    this.state!.deckCount = this.deck.length;
  }
  
  /**
   * 抽一张牌
   */
  private drawCard(): Card {
    if (this.deck.length < 10) {
      this.initializeDeck();
    }
    
    const card = this.deck.pop()!;
    this.state!.deckCount = this.deck.length;
    return card;
  }
  
  /**
   * 计算手牌总点数
   */
  private calculateTotal(cards: Card[]): number {
    let total = 0;
    let aces = 0;
    
    for (const card of cards) {
      total += card.value;
      if (card.rank === 'A') aces++;
    }
    
    // 处理 A 的点数
    while (total > 21 && aces > 0) {
      total -= 10;
      aces--;
    }
    
    return total;
  }
  
  private async sendError(sessionId: string, message: string) {
    const client = this.players.get(sessionId);
    if (client) {
      await client.send(MessageId.ERROR, {
        code: 400,
        message,
      });
    }
  }
}
