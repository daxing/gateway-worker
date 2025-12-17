import { Injectable, Logger } from '@nestjs/common';

/**
 * 鉴权服务
 * 负责验证用户token
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  /**
   * 验证token
   * TODO: 对接实际的鉴权系统
   */
  async verifyToken(token: string): Promise<{ valid: boolean; userId?: string; error?: string }> {
    // 简单的mock实现
    // 实际项目中需要对接JWT验证或外部鉴权服务

    if (!token) {
      return { valid: false, error: 'TOKEN_REQUIRED' };
    }

    // Mock: token格式为 "user_xxx" 直接提取userId
    if (token.startsWith('user_')) {
      const userId = token;
      this.logger.log(`Token verified: ${userId}`);
      return { valid: true, userId };
    }

    // Mock: 简单的token验证
    if (token.length >= 8) {
      const userId = `user_${token.substring(0, 8)}`;
      this.logger.log(`Token verified: ${userId}`);
      return { valid: true, userId };
    }

    return { valid: false, error: 'INVALID_TOKEN' };
  }
}
