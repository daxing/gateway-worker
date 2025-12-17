/**
 * Redis Key 模式定义
 * 所有Key使用 gf: 前缀
 */
export declare const RedisKeys: {
    readonly session: (userId: string) => string;
    readonly userRoom: (userId: string) => string;
    readonly worker: (workerId: string) => string;
    readonly workersAll: () => string;
    readonly workersByType: (gameType: string) => string;
    readonly roomWorker: (roomId: string) => string;
    readonly roomMembers: (roomId: string) => string;
    readonly roomState: (roomId: string) => string;
    readonly roomsAll: () => string;
    readonly roomsByType: (gameType: string) => string;
};
/**
 * Redis Channel 模式定义
 */
export declare const RedisChannels: {
    readonly rpcWorker: (workerId: string) => string;
    readonly rpcGateway: (gatewayId: string) => string;
    readonly broadcast: () => string;
    readonly adminWorker: (workerId: string) => string;
};
//# sourceMappingURL=keys.d.ts.map