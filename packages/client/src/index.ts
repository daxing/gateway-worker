/**
 * @roomkit/client - Client SDK for Gateway-Worker Framework
 * 
 * A TypeScript client SDK inspired by Colyseus, providing an elegant API
 * for connecting to Gateway-Worker game servers.
 * 
 * @example
 * ```typescript
 * import { Client } from '@roomkit/client';
 * 
 * // 定义你的游戏状态类型
 * interface MyGameState {
 *   players: string[];
 *   scores: Record<string, number>;
 * }
 *
 * const client = new Client('ws://localhost:27100/ws');
 * await client.auth('your-token');
 *
 * // 使用泛型指定状态类型
 * const room = await client.joinOrCreate<MyGameState>('game-room');
 *
 * // 享受完整的类型推断
 * room.onStateChange((state) => {
 *   console.log(state.players); // ✓ 类型安全
 * });
 * ```
 * 
 * // Create client
 * const client = new Client('ws://localhost:27100/ws');
 * 
 * // Connect and authenticate
 * await client.auth('player-token');
 * 
 * // Join or create a room
 * const room = await client.joinOrCreate<MyGameState>('poker', {
 *   maxPlayers: 6
 * });
 * 
 * // Listen to state changes
 * room.onStateChange((state) => {
 *   console.log('New state:', state);
 * });
 * 
 * // Listen to custom messages
 * room.onMessage('player_action', (message) => {
 *   console.log('Player action:', message);
 * });
 * 
 * // Send messages
 * room.send('my_action', { type: 'move', x: 10, y: 20 });
 * 
 * // Leave room
 * await room.leave();
 * ```
 */

// Core classes
export { Client, ClientOptions, ConnectionState } from './Client.js';
export { Room, RoomOptions } from './Room.js';

// Type helpers for better TypeScript experience
export {
  defineMessageHandlers,
  isMessageType,
  assertMessageType,
  createTypedSender,
} from './type-helpers.js';

// Type definitions
export type {
  RoomState,
  PlayerInfo,
  AvailableRoom,
  ErrorResponse,
  WsMessage,
  AuthResponse,
  CreateRoomResponse,
  JoinRoomResponse,
  JoinOrCreateResponse,
  RoomListResponse,
  ReconnectInfo,
} from './types.js';

// Default export
export { Client as default } from './Client.js';
