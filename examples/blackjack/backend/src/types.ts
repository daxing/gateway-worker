/**
 * Blackjack Types
 * 
 * Game-specific type definitions for the Blackjack example.
 */

export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface Card {
  suit: Suit;
  rank: Rank;
  hidden?: boolean;
}

export type PlayerStatus = 
  | 'betting'
  | 'playing'
  | 'standing'
  | 'busted'
  | 'blackjack'
  | 'finished';

export type GamePhase = 
  | 'waiting'
  | 'betting'
  | 'dealing'
  | 'playing'
  | 'dealer-turn'
  | 'settling'
  | 'finished';

export interface PlayerHand {
  cards: Card[];
  score: number;
  isSoft: boolean;
  bet: number;
  status: PlayerStatus;
}

export interface BlackjackPlayer {
  userId: string;
  nickname: string;
  chips: number;
  hands: PlayerHand[];
  currentHandIndex: number;
  seatIndex: number;
}

export interface Dealer {
  cards: Card[];
  score: number;
  isSoft: boolean;
}

export interface BlackjackGameState {
  roomId?: string; // 房间ID，用于前端SDK消息路由
  phase: GamePhase;
  players: BlackjackPlayer[];
  dealer: Dealer;
  currentPlayerIndex: number;
  minBet: number;
  maxBet: number;
  phaseTimeLeft?: number; // 当前阶段剩余时间（秒）
  phaseStartTime?: number; // 阶段开始时间戳（毫秒）
}

export type SettlementResult = 'win' | 'lose' | 'push' | 'blackjack';

export interface PlayerSettlement {
  userId: string;
  result: SettlementResult;
  betAmount: number;
  winAmount: number;
  finalChips: number;
}

// Custom message IDs for Blackjack (3100-3199 range)
export const BlackjackMessageId = {
  BET: 3101,
  BET_RES: 3102,
  HIT: 3103,
  STAND: 3104,
  DOUBLE: 3105,
  SPLIT: 3106,
  DEAL: 3110,
  CARD: 3111,
  TURN: 3112,
  RESULT: 3113,
  STATE: 3114,
  GET_STATE: 3115, // 客户端请求游戏状态
} as const;
