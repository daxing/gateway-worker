import { Room, ClientProxy } from '@roomkit/worker';
import { MessageType } from '@roomkit/core';

interface PlayerInfo {
  name: string;
  joinedAt: number;
}

/**
 * MyRoom - 基础房间示例
 * 演示基本的房间功能和玩家管理
 */
export class MyRoom extends Room {
  private playersData = new Map<string, PlayerInfo>();

  // 房间初始化
  async onCreate(options: Record<string, unknown>): Promise<void> {
    console.log('Room created!', options);
  }

  // 玩家加入
  async onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void> {
    console.log(client.userId, 'joined!');
    
    const playerInfo: PlayerInfo = {
      name: (options.name as string) || 'Anonymous',
      joinedAt: Date.now(),
    };
    
    this.playersData.set(client.userId, playerInfo);

    // 通知其他玩家
    await this.broadcast('player-joined', {
      userId: client.userId,
      name: playerInfo.name,
      playerCount: this.playersData.size,
    }, client.userId);
    
    // 发送当前房间状态给新玩家
    await client.send(MessageType.MSG_STATE_FULL, {
      players: Array.from(this.playersData.entries()).map(([id, info]) => ({
        userId: id,
        ...info,
      })),
      playerCount: this.playersData.size,
    });
  }

  // 处理玩家消息
  async onMessage(client: ClientProxy, type: string, payload: unknown): Promise<void> {
    console.log('Message from', client.userId, ':', type, payload);

    // 广播消息给所有玩家
    await this.broadcast('message', {
      from: client.userId,
      type,
      payload,
      timestamp: Date.now(),
    });
  }

  // 玩家离开
  async onLeave(client: ClientProxy, reason: string): Promise<void> {
    console.log(client.userId, 'left! Reason:', reason);
    
    this.playersData.delete(client.userId);

    await this.broadcast('player-left', {
      userId: client.userId,
      playerCount: this.playersData.size,
    });
  }

  // 房间销毁
  async onDispose(): Promise<void> {
    console.log('Room disposed!');
  }
}
