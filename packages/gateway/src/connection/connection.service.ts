import { Injectable, Logger } from '@nestjs/common';
import { WebSocket } from 'ws';
import { v4 as uuid } from 'uuid';
import { Connection, ConnectionStatus } from '@roomkit/core';

@Injectable()
export class ConnectionService {
  private readonly logger = new Logger(ConnectionService.name);

  private connections = new Map<string, Connection>();
  private sockets = new Map<string, WebSocket>();
  private userConnections = new Map<string, string>(); // userId -> connectionId

  /**
   * 创建新连接
   */
  createConnection(socket: WebSocket): Connection {
    const id = uuid();
    const now = Date.now();

    const connection: Connection = {
      id,
      status: 'connected',
      rooms: new Set<string>(),  // 初始化空房间集合
      lastActivity: now,
      createdAt: now,
    };

    this.connections.set(id, connection);
    this.sockets.set(id, socket);

    this.logger.debug(`New connection: ${id}`);
    return connection;
  }

  /**
   * 获取连接
   */
  getConnection(connectionId: string): Connection | undefined {
    return this.connections.get(connectionId);
  }

  /**
   * 获取连接的WebSocket
   */
  getSocket(connectionId: string): WebSocket | undefined {
    return this.sockets.get(connectionId);
  }

  /**
   * 根据userId获取连接ID
   */
  getConnectionIdByUserId(userId: string): string | undefined {
    return this.userConnections.get(userId);
  }

  /**
   * 更新连接状态
   */
  updateStatus(connectionId: string, status: ConnectionStatus): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      conn.status = status;
      conn.lastActivity = Date.now();
    }
  }

  /**
   * 设置连接的userId
   */
  setUserId(connectionId: string, userId: string): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      conn.userId = userId;
      conn.identifiedAt = Date.now();  // 记录认证时间
      this.userConnections.set(userId, connectionId);
    }
  }

  /**
   * 添加房间到连接（支持多房间）
   */
  addRoom(connectionId: string, roomId: string): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      conn.rooms.add(roomId);
      // 兼容旧代码：currentRoom 指向最新加入的房间
      conn.currentRoom = roomId;
      conn.status = 'in-room';
      conn.lastActivity = Date.now();
      this.logger.debug(`Connection ${connectionId} joined room ${roomId}, rooms: [${[...conn.rooms].join(', ')}]`);
    }
  }

  /**
   * 从连接移除房间
   */
  removeRoom(connectionId: string, roomId: string): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      conn.rooms.delete(roomId);
      // 更新 currentRoom：如果还有其他房间，指向第一个；否则清空
      if (conn.rooms.size > 0) {
        conn.currentRoom = [...conn.rooms][0];
      } else {
        conn.currentRoom = undefined;
        conn.status = 'identified';
      }
      conn.lastActivity = Date.now();
      this.logger.debug(`Connection ${connectionId} left room ${roomId}, rooms: [${[...conn.rooms].join(', ')}]`);
    }
  }

  /**
   * 检查连接是否在指定房间
   */
  isInRoom(connectionId: string, roomId: string): boolean {
    const conn = this.connections.get(connectionId);
    return conn?.rooms.has(roomId) ?? false;
  }

  /**
   * 获取连接所在的所有房间
   */
  getRooms(connectionId: string): string[] {
    const conn = this.connections.get(connectionId);
    return conn ? [...conn.rooms] : [];
  }

  /**
   * 设置连接的房间（兼容旧代码，推荐使用 addRoom/removeRoom）
   * @deprecated 使用 addRoom/removeRoom 代替
   */
  setRoom(connectionId: string, roomId: string | undefined): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      if (roomId) {
        this.addRoom(connectionId, roomId);
      } else {
        // 清空所有房间
        conn.rooms.clear();
        conn.currentRoom = undefined;
        conn.status = 'identified';
        conn.lastActivity = Date.now();
      }
    }
  }

  /**
   * 发送消息给连接（旧格式，使用 msgId）
   */
  send(connectionId: string, msgId: number, payload: unknown): boolean {
    const socket = this.sockets.get(connectionId);
    if (socket && socket.readyState === WebSocket.OPEN) {
      const message = JSON.stringify({ msgId, payload });
      socket.send(message);
      return true;
    }
    return false;
  }

  /**
   * 发送消息给连接（使用 msgType 字符串格式）
   */
  sendByType(connectionId: string, msgType: string, payload: unknown, reqId?: string): boolean {
    const socket = this.sockets.get(connectionId);
    if (socket && socket.readyState === WebSocket.OPEN) {
      const message = reqId 
        ? JSON.stringify({ msgType, payload, reqId })
        : JSON.stringify({ msgType, payload });
      socket.send(message);
      return true;
    }
    return false;
  }

  /**
   * 关闭并移除连接
   */
  removeConnection(connectionId: string, reason?: string): void {
    const conn = this.connections.get(connectionId);
    const socket = this.sockets.get(connectionId);

    if (conn?.userId) {
      this.userConnections.delete(conn.userId);
    }

    if (socket) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.close(1000, reason || 'Connection closed');
      }
      this.sockets.delete(connectionId);
    }

    this.connections.delete(connectionId);
    this.logger.debug(`Connection removed: ${connectionId}, reason: ${reason}`);
  }

  /**
   * 更新最后活动时间
   */
  touch(connectionId: string): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      conn.lastActivity = Date.now();
    }
  }

  /**
   * 获取所有连接数
   */
  getConnectionCount(): number {
    return this.connections.size;
  }

  /**
   * 获取已认证的连接数
   */
  getAuthenticatedCount(): number {
    let count = 0;
    for (const conn of this.connections.values()) {
      if (conn.status === 'identified' || conn.status === 'in-room') {
        count++;
      }
    }
    return count;
  }

  /**
   * 检查超时连接
   */
  checkTimeouts(timeoutMs: number): string[] {
    const now = Date.now();
    const timedOut: string[] = [];

    for (const [id, conn] of this.connections) {
      if (now - conn.lastActivity > timeoutMs) {
        timedOut.push(id);
      }
    }

    return timedOut;
  }

  /**
   * 检查空闲连接（认证后但未加入任何房间）
   * 
   * @param idleTimeoutMs 空闲超时毫秒数
   * @returns 需要清理的连接ID列表
   */
  checkIdleConnections(idleTimeoutMs: number): string[] {
    const now = Date.now();
    const idle: string[] = [];

    for (const [id, conn] of this.connections) {
      // 只检查已认证但未在任何房间的连接
      if (
        conn.status === 'identified' &&
        conn.identifiedAt &&
        conn.rooms.size === 0 &&
        now - conn.identifiedAt > idleTimeoutMs
      ) {
        idle.push(id);
      }
    }

    return idle;
  }

  /**
   * 获取所有连接（用于广播处理）
   */
  getAllConnections(): Map<string, Connection> {
    return this.connections;
  }

  /**
   * 广播重连通知到所有连接
   * @param reason 重连原因
   * @param gracePeriod 宽限期（毫秒）
   * @returns 通知的连接数和失败数
   */
  broadcastReconnect(reason: string = 'server_update', gracePeriod: number = 5000): {
    notified: number;
    failed: number;
  } {
    let notified = 0;
    let failed = 0;

    const message = JSON.stringify({
      type: 'gw:server:reconnect',
      payload: {
        reason,
        gracePeriod,
        timestamp: Date.now(),
      },
    });

    for (const [connectionId, socket] of this.sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(message);
          notified++;
          this.logger.debug(`Sent reconnect notification to ${connectionId}`);
        } catch (error) {
          failed++;
          this.logger.error(`Failed to send reconnect to ${connectionId}`, error);
        }
      } else {
        failed++;
      }
    }

    this.logger.log(
      `Broadcast reconnect notification: ${notified} succeeded, ${failed} failed`
    );

    return { notified, failed };
  }
}
