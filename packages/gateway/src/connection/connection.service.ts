import { Injectable, Logger } from '@nestjs/common';
import { WebSocket } from 'ws';
import { v4 as uuid } from 'uuid';
import { Connection, ConnectionStatus } from '@gw/shared';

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
      this.userConnections.set(userId, connectionId);
    }
  }

  /**
   * 设置连接的房间
   */
  setRoom(connectionId: string, roomId: string | undefined): void {
    const conn = this.connections.get(connectionId);
    if (conn) {
      conn.currentRoom = roomId;
      conn.status = roomId ? 'in-room' : 'identified';
      conn.lastActivity = Date.now();
    }
  }

  /**
   * 发送消息给连接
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
   * 获取所有连接（用于广播处理）
   */
  getAllConnections(): Map<string, Connection> {
    return this.connections;
  }
}
