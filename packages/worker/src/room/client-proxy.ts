import { RedisChannels, WorkerToGatewayMessage, BroadcastMessage } from '@gw/shared';
import { RedisService } from '../redis/redis.service';

/**
 * 客户端代理
 * Worker通过此类与客户端通信
 */
export class ClientProxy {
  constructor(
    public readonly userId: string,
    public readonly connectionId: string,
    public readonly gatewayId: string,
    private readonly redisService: RedisService,
    public readonly workerId: string,
    public roomId?: string,
  ) {}

  /**
   * 发送消息给客户端
   */
  async send(msgId: number, payload: unknown): Promise<void> {
    const message: WorkerToGatewayMessage = {
      type: 'client-response',
      workerId: this.workerId,
      connectionId: this.connectionId,
      msgId,
      payload,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcGateway(this.gatewayId), message);
  }

  /**
   * 发送成功响应
   */
  async sendSuccess(msgId: number, data: Record<string, unknown> = {}): Promise<void> {
    await this.send(msgId, { success: true, ...data });
  }

  /**
   * 发送错误响应
   */
  async sendError(msgId: number, error: string): Promise<void> {
    await this.send(msgId, { success: false, error });
  }

  /**
   * 广播给房间其他玩家
   */
  async broadcast(msgId: number, payload: unknown, excludeSelf = true): Promise<void> {
    if (!this.roomId) {
      console.warn('[ClientProxy] Cannot broadcast without roomId');
      return;
    }

    const message: BroadcastMessage = {
      type: 'room-broadcast',
      workerId: this.workerId,
      roomId: this.roomId,
      excludeUserId: excludeSelf ? this.userId : undefined,
      msgId,
      payload,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.broadcast(), message);
  }

  /**
   * 广播给房间所有玩家（包括自己）
   */
  async broadcastAll(msgId: number, payload: unknown): Promise<void> {
    await this.broadcast(msgId, payload, false);
  }
}
