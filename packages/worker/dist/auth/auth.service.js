"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var AuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
/**
 * 鉴权服务
 * 负责验证用户token
 */
let AuthService = AuthService_1 = class AuthService {
    logger = new common_1.Logger(AuthService_1.name);
    /**
     * 验证token
     * TODO: 对接实际的鉴权系统
     */
    async verifyToken(token) {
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
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = AuthService_1 = __decorate([
    (0, common_1.Injectable)()
], AuthService);
//# sourceMappingURL=auth.service.js.map