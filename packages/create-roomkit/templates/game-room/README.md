# RoomKit Game Room - Tic-Tac-Toe

A turn-based Tic-Tac-Toe game built with RoomKit.

## Features

- 2-player turn-based gameplay
- Real-time game state synchronization
- Win/draw detection
- Game restart functionality
- Player disconnect handling

## Getting Started

### Prerequisites

- Node.js 18+
- Redis server

### Installation

```bash
npm install
```

### Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

### Development

```bash
npm run dev
```

### Production

```bash
npm run build
npm run start:gateway  # Terminal 1
npm run start:worker   # Terminal 2
```

## Client Usage

```typescript
import { createClient } from '@roomkit/client';

const client = createClient('ws://localhost:27100');

// Authenticate
await client.auth({ userId: 'user-123' });

// Join or create a game
const room = await client.joinOrCreate('tictactoe', { 
  username: 'Player1' 
});

// Listen for game state
room.onMessage('game-state', (state) => {
  console.log('Board:', state.board);
  console.log('Your symbol:', state.yourSymbol);
});

// Listen for game events
room.onMessage('game-started', (data) => {
  console.log('Game started!');
});

room.onMessage('move-made', (data) => {
  console.log(`Move at position ${data.position}`);
  console.log('Board:', data.board);
});

room.onMessage('game-over', (data) => {
  if (data.draw) {
    console.log('Game ended in a draw');
  } else {
    console.log('Winner:', data.winnerPlayer.username);
  }
});

// Make a move (position 0-8)
room.send('make-move', { position: 4 });

// Restart game (after game over)
room.send('restart', {});
```

## Game Logic

The Tic-Tac-Toe board is represented as an array of 9 positions:

```
0 | 1 | 2
---------
3 | 4 | 5
---------
6 | 7 | 8
```

## Message Types

### Client → Server

- `make-move` - Make a move
  ```typescript
  { position: number } // 0-8
  ```

- `restart` - Restart the game (after game over)
  ```typescript
  {}
  ```

### Server → Client

- `game-state` - Initial game state (on join)
  ```typescript
  {
    board: (string | null)[],
    players: Player[],
    currentTurn: string | null,
    gameStatus: 'waiting' | 'playing' | 'finished',
    yourSymbol: 'X' | 'O'
  }
  ```

- `game-started` - Game started (2 players ready)
  ```typescript
  {
    currentTurn: string,
    currentPlayer: Player
  }
  ```

- `move-made` - A move was made
  ```typescript
  {
    position: number,
    symbol: 'X' | 'O',
    board: (string | null)[],
    currentTurn: string,
    nextPlayer: Player
  }
  ```

- `game-over` - Game ended
  ```typescript
  {
    winner: string | null,
    winnerPlayer?: Player,
    board: (string | null)[],
    draw?: boolean,
    reason?: 'opponent-left'
  }
  ```

- `game-restarted` - Game was restarted
  ```typescript
  {
    board: (string | null)[],
    currentTurn: string
  }
  ```

## Extending the Game

This template can be easily modified to create other turn-based games:

1. Modify the game state in `TicTacToeRoom.ts`
2. Update the game logic in `handleMove()` and `checkWinner()`
3. Add new message handlers as needed

Possible variations:
- Connect Four
- Checkers
- Chess
- Card games

## License

MIT
