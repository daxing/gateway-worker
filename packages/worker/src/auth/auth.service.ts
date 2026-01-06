import { Injectable, Logger, Inject, Optional } from '@nestjs/common';
import { AuthHandler, AuthResult } from '../config/worker.config';

/**
 * 认证令牌，用于注入自定义认证处理器
 */
export const AUTH_HANDLER = 'AUTH_HANDLER';

/**
 * 鉴权服务
 * 负责验证用户token
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Optional() @Inject(AUTH_HANDLER) private readonly customAuthHandler?: AuthHandler,
  ) {}

  /**
   * 验证token
   * 如果提供了自定义认证处理器，则使用它
   * 否则使用默认的 pass-through 认证（token = userId）
   */
  async verifyToken(token: string): Promise<AuthResult> {
    if (!token) {
      return { valid: false, error: 'TOKEN_REQUIRED' };
    }

    // 如果有自定义认证处理器，使用它
    if (this.customAuthHandler) {
      try {
        const result = await this.customAuthHandler(token);
        if (result.valid) {
          this.logger.log(`Custom auth verified: ${result.userId}`);
        }
        return result;
      } catch (error) {
        this.logger.error(`Custom auth error: ${error}`);
        return { valid: false, error: 'AUTH_ERROR' };
      }
    }

    // 默认认证：pass-through，直接使用 token 作为 userId
    // 这让游戏开发者可以快速开始，后续再实现自己的认证逻辑
    const userId = token.startsWith('user_') ? token : `user_${token}`;
    this.logger.log(`Default auth (pass-through): ${userId}`);
    return { valid: true, userId };
  }
}
