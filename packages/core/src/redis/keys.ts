/**
 * Redis Key 模式定义
 * 所有Key使用 gf: 前缀
 */
export const RedisKeys = {
  // 用户会话
  session: (userId: string) => `gf:session:${userId}`,

  // 用户当前房间
  userRoom: (userId: string) => `gf:user:${userId}:room`,

  // Worker注册信息
  worker: (workerId: string) => `gf:worker:${workerId}`,

  // 所有Worker列表
  workersAll: () => `gf:workers:all`,

  // 按游戏类型的Worker列表
  workersByType: (gameType: string) => `gf:workers:${gameType}`,

  // Gateway注册信息
  gateway: (gatewayId: string) => `gf:gateway:${gatewayId}`,

  // 所有Gateway列表
  gatewaysAll: () => `gf:gateways:all`,

  // 房间到Worker的映射
  roomWorker: (roomId: string) => `gf:room:${roomId}:worker`,

  // 房间成员列表
  roomMembers: (roomId: string) => `gf:room:${roomId}:members`,

  // 房间状态
  roomState: (roomId: string) => `gf:room:${roomId}:state`,

  // 所有房间列表
  roomsAll: () => `gf:rooms:all`,

  // 按游戏类型的房间列表
  roomsByType: (gameType: string) => `gf:rooms:${gameType}`,

  // joinOrCreate 锁（记录正在创建房间的请求数）
  roomCreatingLock: (roomId: string) => `gf:room:${roomId}:creating`,
} as const;

/**
 * Redis Channel 模式定义
 */
export const RedisChannels = {
  // Gateway -> Worker 请求通道
  rpcWorker: (workerId: string) => `gf:rpc:worker:${workerId}`,

  // Worker -> Gateway 响应通道
  rpcGateway: (gatewayId: string) => `gf:rpc:gateway:${gatewayId}`,

  // 广播通道（所有Gateway订阅）
  broadcast: () => `gf:broadcast`,

  // Admin -> Worker 管理通道
  adminWorker: (workerId: string) => `gf:admin:worker:${workerId}`,

  // 房间创建完成通知通道（用于 joinOrCreate 等待机制）
  roomCreated: (roomId: string) => `gf:room:${roomId}:created`,
} as const;
