/**
 * 使用 @gw/state 的 Blackjack 游戏状态定义
 */

import { State, Field, MapField, ArrayField } from '@gw/state';

/**
 * 卡牌类
 */
export class Card {
  @Field('string') suit: string = ''; // 花色
  @Field('string') rank: string = ''; // 点数
  @Field('number') value: number = 0;  // 数值
}

/**
 * 玩家手牌
 */
export class PlayerHand {
  @ArrayField(Card) cards: Card[] = [];
  @Field('number') total: number = 0;
  @Field('boolean') busted: boolean = false;
  @Field('boolean') blackjack: boolean = false;
}

/**
 * 玩家状态
 */
export class PlayerState {
  @Field('string') id: string = '';
  @Field('string') name: string = '';
  @Field('number') chips: number = 1000;
  @Field('number') bet: number = 0;
  @Field('string') status: string = 'waiting'; // waiting, playing, stood, busted, won, lost, push
  @Field('boolean') isReady: boolean = false;
  @Field('boolean') isConnected: boolean = true;
  
  // 手牌（可能有多手，分牌情况）
  @ArrayField(PlayerHand) hands: PlayerHand[] = [];
  @Field('number') currentHandIndex: number = 0;
}

/**
 * 庄家状态
 */
export class DealerState {
  @ArrayField(Card) cards: Card[] = [];
  @Field('number') total: number = 0;
  @Field('boolean') busted: boolean = false;
  @Field('number') hiddenCardIndex: number = 1; // 第几张牌是隐藏的
}

/**
 * Blackjack 游戏状态
 */
export class BlackjackState extends State {
  // 玩家列表
  @MapField(PlayerState) players = new Map<string, PlayerState>();
  
  // 庄家
  @Field(DealerState) dealer: DealerState = new DealerState();
  
  // 游戏状态
  @Field('string') phase: string = 'waiting'; // waiting, betting, dealing, playing, dealer-turn, payout, finished
  @Field('number') round: number = 0;
  @Field('number') minBet: number = 10;
  @Field('number') maxBet: number = 500;
  
  // 当前操作玩家
  @Field('string') currentPlayerId: string = '';
  
  // 牌堆剩余数量
  @Field('number') deckCount: number = 52;
  
  // 计时器
  @Field('number') betTimer: number = 30;
  @Field('number') actionTimer: number = 30;
  
  constructor() {
    super();
    // 开始自动追踪
    this.startTracking({ patchRate: 50 });
  }
}
