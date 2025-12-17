/**
 * 鉴权服务
 * 负责验证用户token
 */
export declare class AuthService {
    private readonly logger;
    /**
     * 验证token
     * TODO: 对接实际的鉴权系统
     */
    verifyToken(token: string): Promise<{
        valid: boolean;
        userId?: string;
        error?: string;
    }>;
}
//# sourceMappingURL=auth.service.d.ts.map