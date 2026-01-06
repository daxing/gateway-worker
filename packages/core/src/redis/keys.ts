/**
 * Redis Key 模式定义
 * 所有Key使用 gw: 前缀
 */
export const RedisKeys = {
  // 用户会话（用于断线重连）
  userSession: (userId: string) => `gw:user:${userId}:session`,

  // 会话令牌到用户ID的映射（用于快速查找）
  sessionToken: (token: string) => `gw:session:token:${token}`,

  // 用户会话（旧版，保留兼容性）
  session: (userId: string) => `gw:session:${userId}`,

  // 用户当前房间
  userRoom: (userId: string) => `gw:user:${userId}:room`,

  // Worker注册信息
  worker: (workerId: string) => `gw:worker:${workerId}`,

  // 所有Worker列表
  workersAll: () => `gw:workers:all`,

  // 按游戏类型的Worker列表
  workersByType: (gameType: string) => `gw:workers:${gameType}`,

  // Gateway注册信息
  gateway: (gatewayId: string) => `gw:gateway:${gatewayId}`,

  // 所有Gateway列表
  gatewaysAll: () => `gw:gateways:all`,

  // 房间到Worker的映射
  roomWorker: (roomId: string) => `gw:room:${roomId}:worker`,

  // 房间成员列表
  roomMembers: (roomId: string) => `gw:room:${roomId}:members`,

  // 房间状态
  roomState: (roomId: string) => `gw:room:${roomId}:state`,

  // 所有房间列表
  roomsAll: () => `gw:rooms:all`,

  // 按游戏类型的房间列表
  roomsByType: (gameType: string) => `gw:rooms:${gameType}`,

  // joinOrCreate 锁（记录正在创建房间的请求数）
  roomCreatingLock: (roomId: string) => `gw:room:${roomId}:creating`,
} as const;

/**
 * Redis Channel 模式定义
 */
export const RedisChannels = {
  // Gateway -> Worker 请求通道
  rpcWorker: (workerId: string) => `gw:rpc:worker:${workerId}`,

  // Worker -> Gateway 响应通道
  rpcGateway: (gatewayId: string) => `gw:rpc:gateway:${gatewayId}`,

  // 广播通道（所有Gateway订阅）
  broadcast: () => `gw:broadcast`,

  // Admin -> Worker 管理通道
  adminWorker: (workerId: string) => `gw:admin:worker:${workerId}`,

  // 房间创建完成通知通道（用于 joinOrCreate 等待机制）
  roomCreated: (roomId: string) => `gw:room:${roomId}:created`,

  // 房间迁移请求通道
  migrationRequest: (targetWorkerId: string) => `gw:migration:request:${targetWorkerId}`,

  // 房间迁移确认通道
  migrationConfirm: (roomId: string) => `gw:migration:confirm:${roomId}`,

  // 房间接管请求通道（广播）
  takeoverRequest: () => `gw:takeover:request`,

  // 路由更新通道（广播到所有 Gateway）
  routeUpdate: () => `gw:route:update`,
} as const;
