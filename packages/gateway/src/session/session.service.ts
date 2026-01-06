import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { RedisKeys, UserSession } from '@roomkit/core';
import { v4 as uuid } from 'uuid';

/**
 * 会话管理服务
 * 
 * 负责管理用户会话信息，支持断线重连
 * - 会话存储在 Redis 中
 * - 使用 TTL 自动过期（默认 5 分钟）
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  
  /** 会话过期时间（秒） */
  private readonly SESSION_TTL = 5 * 60; // 5分钟

  constructor(private readonly redisService: RedisService) {}

  /**
   * 创建或更新用户会话
   */
  async createOrUpdateSession(
    userId: string,
    options?: {
      gatewayId?: string;
      connectionId?: string;
      rooms?: Array<{ roomId: string; gameType: string }>;
    }
  ): Promise<string> {
    const redis = this.redisService.client;
    
    // 尝试获取现有会话
    let existingSession = await this.getSessionByUserId(userId);
    let sessionToken: string;
    
    if (existingSession) {
      // 更新现有会话
      sessionToken = existingSession.sessionToken;
      
      const session: UserSession = {
        ...existingSession,
        gatewayId: options?.gatewayId ?? existingSession.gatewayId,
        connectionId: options?.connectionId ?? existingSession.connectionId,
        rooms: options?.rooms ?? existingSession.rooms,
        lastActivity: Date.now(),
      };
      
      await this.saveSession(session);
      this.logger.debug(`Updated session for user ${userId}`);
    } else {
      // 创建新会话
      sessionToken = uuid();
      
      const session: UserSession = {
        userId,
        sessionToken,
        gatewayId: options?.gatewayId,
        connectionId: options?.connectionId,
        rooms: options?.rooms || [],
        lastActivity: Date.now(),
        createdAt: Date.now(),
      };
      
      await this.saveSession(session);
      this.logger.log(`Created new session for user ${userId}`);
    }
    
    return sessionToken;
  }

  /**
   * 保存会话到 Redis（带 TTL）
   */
  private async saveSession(session: UserSession): Promise<void> {
    const redis = this.redisService.client;
    const userSessionKey = RedisKeys.userSession(session.userId);
    const tokenKey = RedisKeys.sessionToken(session.sessionToken);
    
    // 保存用户会话信息
    await redis.setex(
      userSessionKey,
      this.SESSION_TTL,
      JSON.stringify(session)
    );
    
    // 保存令牌到用户ID的映射（用于快速查找）
    await redis.setex(
      tokenKey,
      this.SESSION_TTL,
      session.userId
    );
  }

  /**
   * 根据令牌获取会话
   */
  async getSessionByToken(token: string): Promise<UserSession | null> {
    const redis = this.redisService.client;
    const tokenKey = RedisKeys.sessionToken(token);
    
    // 先通过令牌找到 userId
    const userId = await redis.get(tokenKey);
    if (!userId) {
      return null;
    }
    
    // 再获取完整会话信息
    return this.getSessionByUserId(userId);
  }

  /**
   * 根据用户ID获取会话
   */
  async getSessionByUserId(userId: string): Promise<UserSession | null> {
    const redis = this.redisService.client;
    const userSessionKey = RedisKeys.userSession(userId);
    
    const data = await redis.get(userSessionKey);
    if (!data) {
      return null;
    }
    
    try {
      return JSON.parse(data) as UserSession;
    } catch (error) {
      this.logger.error(`Failed to parse session for user ${userId}:`, error);
      return null;
    }
  }

  /**
   * 添加房间到会话（包含房间类型）
   */
  async addRoomToSession(userId: string, roomId: string, gameType: string): Promise<void> {
    const session = await this.getSessionByUserId(userId);
    if (!session) {
      this.logger.warn(`Session not found for user ${userId}`);
      return;
    }
    
    if (!session.rooms.find(r => r.roomId === roomId)) {
      session.rooms.push({ roomId, gameType });
      session.lastActivity = Date.now();
      await this.saveSession(session);
      this.logger.debug(`Added room ${roomId} (${gameType}) to session for user ${userId}`);
    }
  }

  /**
   * 从会话中移除房间
   */
  async removeRoomFromSession(userId: string, roomId: string): Promise<void> {
    const session = await this.getSessionByUserId(userId);
    if (!session) {
      return;
    }
    
    session.rooms = session.rooms.filter(r => r.roomId !== roomId);
    session.lastActivity = Date.now();
    await this.saveSession(session);
    this.logger.debug(`Removed room ${roomId} from session for user ${userId}`);
  }

  /**
   * 更新会话的连接信息
   */
  async updateConnectionInfo(
    userId: string,
    gatewayId: string,
    connectionId: string
  ): Promise<void> {
    const session = await this.getSessionByUserId(userId);
    if (!session) {
      this.logger.warn(`Session not found for user ${userId}`);
      return;
    }
    
    session.gatewayId = gatewayId;
    session.connectionId = connectionId;
    session.lastActivity = Date.now();
    await this.saveSession(session);
  }

  /**
   * 刷新会话的 TTL（智能刷新）
   * 
   * 只有当 TTL 剩余时间少于阈值时才刷新，避免频繁写入
   * @param userId 用户ID
   * @param forceRefresh 是否强制刷新（默认false）
   */
  async refreshSession(userId: string, forceRefresh = false): Promise<void> {
    const redis = this.redisService.client;
    const userSessionKey = RedisKeys.userSession(userId);
    
    if (!forceRefresh) {
      // 检查剩余 TTL
      const ttl = await redis.ttl(userSessionKey);
      
      // 如果 TTL 大于 2 分钟，不需要刷新
      if (ttl > 120) {
        return;
      }
      
      // 如果 TTL 为 -2（key不存在）或 -1（无过期时间），不刷新
      if (ttl < 0) {
        return;
      }
    }
    
    // 获取并刷新 session
    const session = await this.getSessionByUserId(userId);
    if (session) {
      session.lastActivity = Date.now();
      await this.saveSession(session);
      this.logger.debug(`Refreshed session for user ${userId}`);
    }
  }

  /**
   * 删除会话
   */
  async deleteSession(userId: string): Promise<void> {
    const redis = this.redisService.client;
    const session = await this.getSessionByUserId(userId);
    
    if (session) {
      await redis.del(RedisKeys.userSession(userId));
      await redis.del(RedisKeys.sessionToken(session.sessionToken));
      this.logger.debug(`Deleted session for user ${userId}`);
    }
  }
}
