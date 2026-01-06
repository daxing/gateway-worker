import { RedisChannels, WorkerToGatewayMessage, BroadcastMessage, MessageType } from '@roomkit/core';
import { RedisService } from '../redis/redis.service';

/**
 * 客户端代理
 * Worker通过此类与客户端通信
 */
export class ClientProxy {
  /** 认证数据，来自 Room.onAuth 的返回值 */
  auth?: unknown;
  
  constructor(
    /** 用户 ID（在 Gateway 层 gw:auth 确定，不可更改） */
    public readonly userId: string,
    public readonly connectionId: string,
    public readonly gatewayId: string,
    private readonly redisService: RedisService,
    public readonly workerId: string,
    public roomId?: string,
  ) {}

  /**
   * 发送消息给客户端
   * 
   * @param msgIdOrType - 消息ID（数字，兼容旧版本）或消息类型（字符串，推荐）
   * @param payload - 消息负载
   */
  async send(msgIdOrType: number | string, payload: unknown): Promise<void> {
    // 在payload中注入roomId，让客户端知道消息来自哪个房间
    const payloadWithRoom = this.roomId && typeof payload === 'object' && payload !== null
      ? { ...(payload as Record<string, unknown>), roomId: this.roomId }
      : payload;
    
    // 判断是使用新的字符串类型还是旧的数字ID
    const isNewFormat = typeof msgIdOrType === 'string';
    
    const message: WorkerToGatewayMessage = {
      type: 'client-response',
      workerId: this.workerId,
      connectionId: this.connectionId,
      // 新格式使用 msgType，旧格式使用 msgId
      ...(isNewFormat ? { msgType: msgIdOrType } : { msgId: msgIdOrType }),
      payload: payloadWithRoom,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.rpcGateway(this.gatewayId), message);
  }

  /**
   * 发送成功响应
   */
  async sendSuccess(msgIdOrType: number | string, data: Record<string, unknown> = {}): Promise<void> {
    await this.send(msgIdOrType, { success: true, ...data });
  }

  /**
   * 发送错误响应
   */
  async sendError(msgIdOrType: number | string, error: string): Promise<void> {
    await this.send(msgIdOrType, { success: false, error });
  }

  /**
   * 广播给房间其他玩家
   */
  async broadcast(msgType: string, payload: unknown, excludeSelf = true): Promise<void> {
    if (!this.roomId) {
      console.warn('[ClientProxy] Cannot broadcast without roomId');
      return;
    }

    const message: BroadcastMessage = {
      type: 'room-broadcast',
      workerId: this.workerId,
      roomId: this.roomId,
      excludeUserId: excludeSelf ? this.userId : undefined,
      msgType,
      payload,
      timestamp: Date.now(),
    };

    await this.redisService.publish(RedisChannels.broadcast(), message);
  }

  /**
   * 广播给房间所有玩家（包括自己）
   */
  async broadcastAll(msgType: string, payload: unknown): Promise<void> {
    await this.broadcast(msgType, payload, false);
  }
}
