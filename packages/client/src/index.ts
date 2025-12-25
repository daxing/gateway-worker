/**
 * @gw/client - Client SDK for Gateway-Worker Framework
 * 
 * A TypeScript client SDK inspired by Colyseus, providing an elegant API
 * for connecting to Gateway-Worker game servers.
 * 
 * @example
 * ```typescript
 * import { Client } from '@gw/client';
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

// Re-export MessageId and MessageType from core
export { MessageId, MessageType } from '@gw/core';

// Default export
export { Client as default } from './Client.js';
