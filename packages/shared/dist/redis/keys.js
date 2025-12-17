"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RedisChannels = exports.RedisKeys = void 0;
/**
 * Redis Key 模式定义
 * 所有Key使用 gf: 前缀
 */
exports.RedisKeys = {
    // 用户会话
    session: (userId) => `gf:session:${userId}`,
    // 用户当前房间
    userRoom: (userId) => `gf:user:${userId}:room`,
    // Worker注册信息
    worker: (workerId) => `gf:worker:${workerId}`,
    // 所有Worker列表
    workersAll: () => `gf:workers:all`,
    // 按游戏类型的Worker列表
    workersByType: (gameType) => `gf:workers:${gameType}`,
    // 房间到Worker的映射
    roomWorker: (roomId) => `gf:room:${roomId}:worker`,
    // 房间成员列表
    roomMembers: (roomId) => `gf:room:${roomId}:members`,
    // 房间状态
    roomState: (roomId) => `gf:room:${roomId}:state`,
    // 所有房间列表
    roomsAll: () => `gf:rooms:all`,
    // 按游戏类型的房间列表
    roomsByType: (gameType) => `gf:rooms:${gameType}`,
};
/**
 * Redis Channel 模式定义
 */
exports.RedisChannels = {
    // Gateway -> Worker 请求通道
    rpcWorker: (workerId) => `gf:rpc:worker:${workerId}`,
    // Worker -> Gateway 响应通道
    rpcGateway: (gatewayId) => `gf:rpc:gateway:${gatewayId}`,
    // 广播通道（所有Gateway订阅）
    broadcast: () => `gf:broadcast`,
    // Admin -> Worker 管理通道
    adminWorker: (workerId) => `gf:admin:worker:${workerId}`,
};
//# sourceMappingURL=keys.js.map