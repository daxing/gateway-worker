import { Room, ClientProxy } from '@roomkit/worker';
import { MessageType } from '@roomkit/core';

interface Player {
  userId: string;
  username: string;
  symbol: 'X' | 'O';
}

/**
 * TicTacToeRoom - 井字棋游戏房间
 * 演示双人对战游戏的实现
 */
export class TicTacToeRoom extends Room {
  private players = new Map<string, Player>();
  private board: (string | null)[] = Array(9).fill(null);
  private currentTurn: string | null = null;
  private winner: string | null = null;
  private gameStatus: 'waiting' | 'playing' | 'finished' = 'waiting';

  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log('TicTacToe room created!');
  }

  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    const username = (options.username as string) || `Player${this.players.size + 1}`;
    const symbol = this.players.size === 0 ? 'X' : 'O';

    const player: Player = {
      userId: client.userId,
      username,
      symbol,
    };

    this.players.set(client.userId, player);

    // 发送游戏状态给新玩家
    await client.send('game-state', {
      board: this.board,
      players: Array.from(this.players.values()),
      currentTurn: this.currentTurn,
      gameStatus: this.gameStatus,
      yourSymbol: symbol,
    });

    // 通知所有玩家
    await this.broadcast('player-joined', {
      player,
      playerCount: this.players.size,
    }, client.userId);

    // 当有2名玩家时开始游戏
    if (this.players.size === 2) {
      await this.startGame();
    }

    console.log(`${username} (${symbol}) joined`);
  }

  private async startGame(): Promise<void> {
    // X先手
    const firstPlayer = Array.from(this.players.values()).find(p => p.symbol === 'X');
    this.currentTurn = firstPlayer?.userId || null;
    this.gameStatus = 'playing';

    await this.broadcast('game-started', {
      currentTurn: this.currentTurn,
      currentPlayer: firstPlayer,
    });

    console.log('Game started!');
  }

  async onMessage(client: ClientProxy, type: string, payload: unknown): Promise<void> {
    if (type === 'make-move') {
      await this.handleMove(client, payload as { position: number });
    } else if (type === 'restart') {
      await this.handleRestart();
    }
  }

  private async handleMove(client: ClientProxy, payload: { position: number }): Promise<void> {
    const { position } = payload;

    // 验证移动
    if (this.gameStatus !== 'playing') {
      await client.send('error', { message: 'Game is not in progress' });
      return;
    }

    if (this.currentTurn !== client.userId) {
      await client.send('error', { message: 'Not your turn' });
      return;
    }

    if (position < 0 || position > 8 || this.board[position] !== null) {
      await client.send('error', { message: 'Invalid move' });
      return;
    }

    // 执行移动
    const player = this.players.get(client.userId)!;
    this.board[position] = player.symbol;

    // 检查胜者
    const winner = this.checkWinner();
    if (winner) {
      this.winner = winner;
      this.gameStatus = 'finished';
      await this.broadcast('game-over', {
        winner,
        winnerPlayer: this.players.get(winner),
        board: this.board,
      });
      return;
    }

    // 检查平局
    if (this.board.every(cell => cell !== null)) {
      this.gameStatus = 'finished';
      await this.broadcast('game-over', {
        winner: null,
        board: this.board,
        draw: true,
      });
      return;
    }

    // 切换回合
    this.currentTurn = Array.from(this.players.keys())
      .find(id => id !== client.userId) || null;

    // 广播移动
    await this.broadcast('move-made', {
      position,
      symbol: player.symbol,
      board: this.board,
      currentTurn: this.currentTurn,
      nextPlayer: this.players.get(this.currentTurn!),
    });
  }

  private checkWinner(): string | null {
    const winPatterns = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8], // 横向
      [0, 3, 6], [1, 4, 7], [2, 5, 8], // 纵向
      [0, 4, 8], [2, 4, 6]             // 对角线
    ];

    for (const pattern of winPatterns) {
      const [a, b, c] = pattern;
      if (this.board[a] && 
          this.board[a] === this.board[b] && 
          this.board[a] === this.board[c]) {
        // 找到持有此符号的玩家
        for (const [userId, player] of this.players.entries()) {
          if (player.symbol === this.board[a]) {
            return userId;
          }
        }
      }
    }

    return null;
  }

  private async handleRestart(): Promise<void> {
    if (this.gameStatus !== 'finished') {
      return;
    }

    // 重置棋盘
    this.board = Array(9).fill(null);
    this.winner = null;
    this.gameStatus = 'playing';
    
    // X先手
    const firstPlayer = Array.from(this.players.values()).find(p => p.symbol === 'X');
    this.currentTurn = firstPlayer?.userId || null;

    await this.broadcast('game-restarted', {
      board: this.board,
      currentTurn: this.currentTurn,
    });

    console.log('Game restarted');
  }

  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    const player = this.players.get(client.userId);
    if (!player) return;

    this.players.delete(client.userId);

    // 如果游戏进行中，玩家离开则结束游戏
    if (this.gameStatus === 'playing') {
      const remainingPlayer = Array.from(this.players.values())[0];
      this.gameStatus = 'finished';
      this.winner = remainingPlayer?.userId || null;

      await this.broadcast('game-over', {
        winner: this.winner,
        reason: 'opponent-left',
        winnerPlayer: remainingPlayer,
      });
    }

    await this.broadcast('player-left', {
      userId: client.userId,
      username: player.username,
    });

    console.log(`${player.username} left`);
  }

  async onDispose(): Promise<void> {
    console.log('TicTacToe room disposed');
  }
}
