# Gateway-Worker 架构分析与优化方案

## 一、Gateway-Worker 职责分析

### 1.1 当前架构职责

#### Gateway 层职责
| 职责 | 描述 | 必要性 |
|------|------|--------|
| WebSocket 连接管理 | 建立、维护、断开连接 | ✅ 核心职责 |
| 连接状态追踪 | connected → identified → in-room | ✅ 核心职责 |
| 心跳检测 | 检查连接存活 | ✅ 核心职责 |
| 速率限制 | 防止恶意请求 | ✅ 安全职责 |
| **用户认证（userId 管理）** | 验证并存储 userId | ⚠️ **待分析** |
| 消息路由 | 根据 roomId 路由到正确的 Worker | ✅ 核心职责 |
| 房间成员查询 | 查询用户所在房间 | ✅ 路由依赖 |

#### Worker 层职责
| 职责 | 描述 | 必要性 |
|------|------|--------|
| 房间生命周期管理 | 创建、销毁房间 | ✅ 核心职责 |
| 游戏逻辑处理 | 处理 onMessage | ✅ 核心职责 |
| 状态同步 | 发送 STATE_FULL/STATE_DELTA | ✅ 核心职责 |
| **用户认证验证** | 验证 token | ⚠️ **待分析** |
| **房间鉴权** | onAuth | ✅ 业务职责 |

### 1.2 问题分析：Gateway 层 userId 管理是否多余？

#### 当前流程
```
Client → Gateway → AUTH_REQ → Worker(AuthService) → AUTH_RES → Gateway(保存userId)
                                                              ↓
                                        Gateway 后续请求都带上 userId 转发给 Worker
```

#### 存在的问题

1. **双重验证开销**
   - Gateway 层验证连接是否 identified
   - Worker 层 AuthService 验证 token

2. **职责边界模糊**
   - Colyseus 模式：所有认证都在 Room.onAuth 中
   - 当前模式：Gateway 做连接级认证，Room.onAuth 做房间级认证

3. **对比 Colyseus 设计**
   ```typescript
   // Colyseus: 认证发生在加入房间时
   client.joinOrCreate("my_room", { token: "xxx" })
   
   // Room 中
   static async onAuth(token, options, context) {
     return JWT.verify(token); // 返回 userData
   }
   
   onJoin(client, options, auth) {
     console.log(client.auth); // 认证数据
   }
   ```

#### 结论：当前设计有其合理性，但可以简化

**保留 Gateway 层认证的理由：**
1. **连接复用**：一个用户连接后可以加入多个房间，不需要每次都重新验证
2. **安全性**：未认证的连接不能发送任何业务消息
3. **反向推送**：Gateway 需要知道 userId 来推送消息

**可以简化的部分：**
1. 将 "连接认证" 和 "房间鉴权" 完全分离
2. 连接认证可以极简化（只验证 token 有效性）
3. 业务鉴权（密码、白名单等）完全在 Room.onAuth 中

---

## 二、消息 ID 优化方案：数字 → 字符串

### 2.1 当前问题

```typescript
// 前端需要记住这些数字
const MessageId = {
  AUTH_REQ: 1001,
  JOIN_ROOM_REQ: 2003,
  // ...
};
```

问题：
- 数字 ID 语义不清
- 前端需要维护一份 ID 映射
- 新开发者难以理解

### 2.2 Colyseus 的做法

Colyseus 内部使用二进制协议编码（单字节），但暴露给开发者的是语义化方法：
```typescript
// Colyseus 客户端
room.send("move", { x: 10, y: 20 });
room.onMessage("chat", (message) => { ... });
```

### 2.3 优化方案

#### 方案 A：混合模式（推荐）

**内置消息使用字符串常量，保持框架语义清晰：**

```typescript
// @gw/core/src/protocol/message-type.ts
export const MessageType = {
  // 系统消息（框架内置）
  CONNECT: 'gw:connect',           // 连接成功通知（服务端→客户端）
  AUTH: 'gw:auth',                 // 认证请求
  AUTH_OK: 'gw:auth:ok',           // 认证成功
  AUTH_FAIL: 'gw:auth:fail',       // 认证失败
  HEARTBEAT: 'gw:heartbeat',       // 心跳
  HEARTBEAT_ACK: 'gw:heartbeat:ack',
  KICK: 'gw:kick',                 // 踢出连接

  // 房间消息（框架内置）
  JOIN: 'gw:room:join',            // 加入房间请求
  JOIN_OK: 'gw:room:join:ok',      // 加入成功
  JOIN_FAIL: 'gw:room:join:fail',  // 加入失败
  LEAVE: 'gw:room:leave',          // 离开房间请求
  LEAVE_OK: 'gw:room:leave:ok',    // 离开成功
  CREATE: 'gw:room:create',        // 创建房间请求
  CREATE_OK: 'gw:room:create:ok',  // 创建成功
  CREATE_FAIL: 'gw:room:create:fail',

  // 重连
  RECONNECT: 'gw:reconnect',       // 重连请求
  RECONNECT_OK: 'gw:reconnect:ok',
  RECONNECT_FAIL: 'gw:reconnect:fail',

  // 状态同步（框架内置）
  STATE_FULL: 'gw:state:full',     // 完整状态
  STATE_DELTA: 'gw:state:delta',   // 增量更新
  PLAYER_JOIN: 'gw:player:join',   // 玩家加入通知
  PLAYER_LEAVE: 'gw:player:leave', // 玩家离开通知

  // 错误
  ERROR: 'gw:error',
} as const;

export type MessageType = typeof MessageType[keyof typeof MessageType];

// 判断是否为框架内置消息
export function isBuiltinMessage(type: string): boolean {
  return type.startsWith('gw:');
}
```

**用户自定义消息使用任意字符串：**
```typescript
// 游戏代码
room.send('game:move', { x: 10, y: 20 });
room.send('chat:message', { text: 'Hello' });
```

#### 消息结构变化

**当前结构：**
```typescript
interface ClientMessage {
  msgId: number;
  payload: unknown;
  roomId?: string;
}
```

**优化后结构：**
```typescript
interface ClientMessage {
  type: string;       // 消息类型（字符串）
  payload?: unknown;  // 消息负载
  roomId?: string;    // 目标房间（多房间时必须）
}
```

### 2.4 完整的内置消息列表

```typescript
export const BuiltinMessages = {
  // ===== 连接层 =====
  'gw:connect': {
    description: '连接成功通知',
    direction: 'server→client',
    payload: { connectionId: string }
  },
  'gw:auth': {
    description: '认证请求',
    direction: 'client→server',
    payload: { token: string }
  },
  'gw:auth:ok': {
    description: '认证成功',
    direction: 'server→client',
    payload: { userId: string }
  },
  'gw:auth:fail': {
    description: '认证失败',
    direction: 'server→client',
    payload: { error: string }
  },
  'gw:heartbeat': {
    description: '心跳请求',
    direction: 'both',
    payload: { timestamp: number }
  },
  'gw:heartbeat:ack': {
    description: '心跳响应',
    direction: 'both',
    payload: { timestamp: number }
  },
  'gw:kick': {
    description: '踢出连接',
    direction: 'server→client',
    payload: { reason: string }
  },

  // ===== 房间层 =====
  'gw:room:join': {
    description: '加入房间',
    direction: 'client→server',
    payload: { roomId?: string, gameType: string, options?: object }
  },
  'gw:room:join:ok': {
    description: '加入成功',
    direction: 'server→client',
    payload: { roomId: string, reconnectionToken?: string }
  },
  'gw:room:join:fail': {
    description: '加入失败',
    direction: 'server→client',
    payload: { error: string }
  },
  'gw:room:leave': {
    description: '离开房间',
    direction: 'client→server',
    payload: { roomId?: string }
  },
  'gw:room:leave:ok': {
    description: '离开成功',
    direction: 'server→client',
    payload: { roomId: string }
  },
  'gw:room:create': {
    description: '创建房间',
    direction: 'client→server',
    payload: { gameType: string, options?: object }
  },
  'gw:room:create:ok': {
    description: '创建成功',
    direction: 'server→client',
    payload: { roomId: string }
  },
  'gw:room:create:fail': {
    description: '创建失败',
    direction: 'server→client',
    payload: { error: string }
  },

  // ===== 重连 =====
  'gw:reconnect': {
    description: '重连请求',
    direction: 'client→server',
    payload: { reconnectionToken: string }
  },
  'gw:reconnect:ok': {
    description: '重连成功',
    direction: 'server→client',
    payload: { roomId: string }
  },
  'gw:reconnect:fail': {
    description: '重连失败',
    direction: 'server→client',
    payload: { error: string }
  },

  // ===== 状态同步 =====
  'gw:state:full': {
    description: '完整状态',
    direction: 'server→client',
    payload: { state: object } | { binary: true, data: number[] }
  },
  'gw:state:delta': {
    description: '增量更新',
    direction: 'server→client',
    payload: { patches: Patch[] }
  },
  'gw:player:join': {
    description: '玩家加入通知',
    direction: 'server→client',
    payload: { userId: string, playerInfo?: object }
  },
  'gw:player:leave': {
    description: '玩家离开通知',
    direction: 'server→client',
    payload: { userId: string, reason?: string }
  },

  // ===== 错误 =====
  'gw:error': {
    description: '错误消息',
    direction: 'server→client',
    payload: { code: string, message: string }
  },
} as const;
```

---

## 三、将鉴权移到 onAuth（Colyseus 风格）

### 3.1 Colyseus 的 onAuth 设计

```typescript
// Colyseus Room
class MyRoom extends Room {
  // 静态方法（推荐）：在创建房间实例前验证
  static async onAuth(token: string, options: any, context: AuthContext) {
    const userdata = await JWT.verify(token);
    return userdata; // 返回值会传给 onJoin
  }

  // 实例方法：需要房间实例时使用
  async onAuth(client: Client, options: any, context: AuthContext) {
    return true;
  }

  async onJoin(client: Client, options: any, auth: any) {
    console.log(client.auth); // 包含 onAuth 返回的数据
  }
}

// 客户端
client.auth.token = "jwt_token"; // 设置认证token
client.joinOrCreate("my_room", { password: "xxx" });
```

### 3.2 优化后的设计

#### 核心思想：连接认证 vs 房间鉴权

| 阶段 | 职责 | 执行位置 | 描述 |
|------|------|----------|------|
| **连接认证** | 验证用户身份 | Gateway + Worker | 确定"你是谁" |
| **房间鉴权** | 验证加入权限 | Room.onAuth | 确定"你能否进入" |

#### 新的流程设计

```
1. 建立连接
   Client → Gateway: connect
   Gateway → Client: gw:connect { connectionId }

2. 认证（可选，取决于游戏需求）
   方式A：预先认证
   Client → Gateway: gw:auth { token }
   Gateway → Worker: 验证 token
   Worker → Gateway: AUTH_OK { userId }
   Gateway → Client: gw:auth:ok { userId }
   
   方式B：加入房间时认证（Colyseus 风格）
   跳过独立认证，直接在 joinOrCreate 时传入 token

3. 加入房间（认证 + 鉴权 一体化）
   Client → Gateway: gw:room:join { gameType, token, options }
   Gateway → Worker: JOIN_REQUEST
   Worker:
     - 调用 Room.onAuth(client, { token, ...options }, context)
     - onAuth 返回 truthy → 继续 onJoin
     - onAuth 返回 falsy/throw → 拒绝加入
   Worker → Gateway → Client: gw:room:join:ok/fail
```

#### 优化后的 Room.onAuth

```typescript
export interface AuthContext {
  /** 认证 token */
  token?: string;
  /** 客户端 IP */
  ip?: string;
  /** 请求头 */
  headers?: Record<string, string>;
  /** 连接 ID */
  connectionId: string;
  /** Gateway ID */
  gatewayId: string;
}

export abstract class GameRoom<T = any> {
  /**
   * 静态认证方法（推荐）
   * 在创建房间实例前验证用户身份
   * 
   * @param token - 客户端传入的认证 token
   * @param options - 加入房间的选项
   * @param context - 认证上下文
   * @returns 返回用户数据（truthy）或 false/throw 拒绝
   * 
   * @example
   * ```typescript
   * static async onAuth(token: string, options: any, context: AuthContext) {
   *   // 验证 JWT
   *   const user = await JWT.verify(token);
   *   if (!user) throw new Error('Invalid token');
   *   
   *   // 验证房间密码
   *   if (options.password !== 'secret') {
   *     throw new ServerError(4001, 'Wrong password');
   *   }
   *   
   *   // 返回用户数据，会附加到 client.auth
   *   return { userId: user.id, username: user.name };
   * }
   * ```
   */
  static async onAuth(
    token: string,
    options: Record<string, unknown>,
    context: AuthContext
  ): Promise<unknown> {
    // 默认实现：信任 Gateway 层的认证
    return true;
  }

  /**
   * 实例认证方法（需要访问房间状态时使用）
   * 
   * @example
   * ```typescript
   * async onAuth(client: ClientProxy, options: any, context: AuthContext) {
   *   // 检查是否在黑名单
   *   if (this.blacklist.has(client.userId)) {
   *     await client.send('gw:error', { 
   *       code: 'BANNED', 
   *       message: 'You are banned' 
   *     });
   *     return false;
   *   }
   *   return true;
   * }
   * ```
   */
  async onAuth(
    client: ClientProxy,
    options: Record<string, unknown>,
    context: AuthContext
  ): Promise<boolean> {
    return true;
  }

  // onJoin 接收 auth 数据
  abstract onJoin(
    client: ClientProxy,
    options: Record<string, unknown>,
    auth?: unknown  // 来自 static onAuth 的返回值
  ): Promise<void>;
}
```

### 3.3 兼容性考虑

保持两种认证模式并存：

```typescript
// 模式1：预先认证（当前模式）
client.auth({ token: 'xxx' });            // 先认证
client.joinOrCreate('game', { ... });     // 再加入

// 模式2：加入时认证（Colyseus 风格）
client.joinOrCreate('game', { 
  token: 'xxx',      // 认证 token
  password: 'abc',   // 房间密码
  // ...其他选项
});
```

---

## 四、实施计划

### Phase 1：消息类型重构（破坏性变更）

1. 创建 `MessageType` 字符串常量
2. 更新 Gateway 消息解析逻辑
3. 更新 Worker 消息处理逻辑
4. 更新客户端 SDK
5. 更新测试前端

### Phase 2：onAuth 增强

1. 添加 `AuthContext` 类型
2. 添加 `static onAuth` 支持
3. 更新 RoomManager 的 joinRoom 流程
4. 将认证数据传递给 onJoin

### Phase 3：Gateway 认证简化

1. 评估是否移除 Gateway 层的 userId 管理
2. 如果保留，简化为仅验证 token 有效性
3. 如果移除，所有认证都在 Room.onAuth 中完成

---

## 五、结论

### Gateway 层 userId 管理是否多余？

**不完全多余，但可以简化。** 建议：
- 保留 Gateway 层的连接状态管理
- 简化认证流程：Gateway 只做 token 有效性检查
- 所有业务鉴权（密码、白名单等）在 Room.onAuth 中

### 消息 ID 优化

**强烈推荐改为字符串类型：**
- 框架内置消息使用 `gw:` 前缀
- 用户消息使用任意字符串
- 更易读、更易扩展

### onAuth 增强

**采用 Colyseus 设计：**
- 支持 `static onAuth`（推荐）和实例 `onAuth`
- 认证数据传递给 onJoin
- 提供 `AuthContext` 访问 token/IP/headers
