/// <reference types="jest" />
import { ConnectionService } from '../../src/connection/connection.service';
import { WebSocket } from 'ws';

describe('ConnectionService', () => {
  let service: ConnectionService;
  let mockSocket: jest.Mocked<WebSocket>;

  beforeEach(() => {
    service = new ConnectionService();

    // 创建模拟的 WebSocket
    mockSocket = {
      readyState: WebSocket.OPEN,
      send: jest.fn(),
      close: jest.fn(),
      on: jest.fn(),
    } as unknown as jest.Mocked<WebSocket>;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createConnection', () => {
    it('should create a new connection with unique ID', () => {
      const connection = service.createConnection(mockSocket);

      expect(connection).toBeDefined();
      expect(connection.id).toBeDefined();
      expect(connection.status).toBe('connected');
      expect(connection.lastActivity).toBeLessThanOrEqual(Date.now());
      expect(connection.createdAt).toBeLessThanOrEqual(Date.now());
    });

    it('should store the connection and socket', () => {
      const connection = service.createConnection(mockSocket);

      expect(service.getConnection(connection.id)).toBe(connection);
      expect(service.getSocket(connection.id)).toBe(mockSocket);
    });

    it('should create unique IDs for multiple connections', () => {
      const conn1 = service.createConnection(mockSocket);
      const conn2 = service.createConnection(mockSocket);

      expect(conn1.id).not.toBe(conn2.id);
    });

    it('should increment connection count', () => {
      expect(service.getConnectionCount()).toBe(0);

      service.createConnection(mockSocket);
      expect(service.getConnectionCount()).toBe(1);

      service.createConnection(mockSocket);
      expect(service.getConnectionCount()).toBe(2);
    });
  });

  describe('getConnection', () => {
    it('should return connection by ID', () => {
      const connection = service.createConnection(mockSocket);
      const retrieved = service.getConnection(connection.id);

      expect(retrieved).toBe(connection);
    });

    it('should return undefined for non-existent ID', () => {
      const result = service.getConnection('non-existent-id');

      expect(result).toBeUndefined();
    });
  });

  describe('updateStatus', () => {
    it('should update connection status', () => {
      const connection = service.createConnection(mockSocket);
      const oldActivity = connection.lastActivity;

      // 模拟时间流逝
      connection.lastActivity -= 10;

      service.updateStatus(connection.id, 'identified');

      expect(connection.status).toBe('identified');
      expect(connection.lastActivity).toBeGreaterThanOrEqual(oldActivity - 10);
    });

    it('should do nothing for non-existent connection', () => {
      // 不应抛出错误
      expect(() => {
        service.updateStatus('non-existent', 'identified');
      }).not.toThrow();
    });
  });

  describe('setUserId', () => {
    it('should set userId on connection', () => {
      const connection = service.createConnection(mockSocket);

      service.setUserId(connection.id, 'user-123');

      expect(connection.userId).toBe('user-123');
    });

    it('should create user-to-connection mapping', () => {
      const connection = service.createConnection(mockSocket);

      service.setUserId(connection.id, 'user-123');

      expect(service.getConnectionIdByUserId('user-123')).toBe(connection.id);
    });
  });

  describe('setRoom', () => {
    it('should set room and update status to in-room', () => {
      const connection = service.createConnection(mockSocket);
      connection.status = 'identified';

      service.setRoom(connection.id, 'room-abc');

      expect(connection.currentRoom).toBe('room-abc');
      expect(connection.status).toBe('in-room');
    });

    it('should clear room and update status to identified', () => {
      const connection = service.createConnection(mockSocket);
      connection.status = 'in-room';
      connection.currentRoom = 'room-abc';

      service.setRoom(connection.id, undefined);

      expect(connection.currentRoom).toBeUndefined();
      expect(connection.status).toBe('identified');
    });
  });

  describe('send', () => {
    it('should send JSON message to socket', () => {
      const connection = service.createConnection(mockSocket);

      const result = service.send(connection.id, 1001, { test: 'data' });

      expect(result).toBe(true);
      expect(mockSocket.send).toHaveBeenCalledWith(
        JSON.stringify({ msgId: 1001, payload: { test: 'data' } }),
      );
    });

    it('should return false for non-existent connection', () => {
      const result = service.send('non-existent', 1001, {});

      expect(result).toBe(false);
    });

    it('should return false when socket is not open', () => {
      const closedSocket = {
        ...mockSocket,
        readyState: WebSocket.CLOSED,
      } as unknown as jest.Mocked<WebSocket>;

      const connection = service.createConnection(closedSocket);
      const result = service.send(connection.id, 1001, {});

      expect(result).toBe(false);
    });
  });

  describe('removeConnection', () => {
    it('should remove connection and socket', () => {
      const connection = service.createConnection(mockSocket);
      const connId = connection.id;

      service.removeConnection(connId, 'test-reason');

      expect(service.getConnection(connId)).toBeUndefined();
      expect(service.getSocket(connId)).toBeUndefined();
      expect(mockSocket.close).toHaveBeenCalledWith(1000, 'test-reason');
    });

    it('should remove user-to-connection mapping', () => {
      const connection = service.createConnection(mockSocket);
      service.setUserId(connection.id, 'user-123');

      service.removeConnection(connection.id);

      expect(service.getConnectionIdByUserId('user-123')).toBeUndefined();
    });

    it('should decrement connection count', () => {
      const conn1 = service.createConnection(mockSocket);
      service.createConnection(mockSocket);

      expect(service.getConnectionCount()).toBe(2);

      service.removeConnection(conn1.id);

      expect(service.getConnectionCount()).toBe(1);
    });
  });

  describe('touch', () => {
    it('should update lastActivity timestamp', () => {
      const connection = service.createConnection(mockSocket);
      const originalTime = connection.lastActivity;

      // 模拟时间流逝
      connection.lastActivity = originalTime - 1000;

      service.touch(connection.id);

      expect(connection.lastActivity).toBeGreaterThan(originalTime - 1000);
    });
  });

  describe('getAuthenticatedCount', () => {
    it('should count only authenticated connections', () => {
      const conn1 = service.createConnection(mockSocket);
      const conn2 = service.createConnection(mockSocket);
      const conn3 = service.createConnection(mockSocket);

      conn1.status = 'connected';
      conn2.status = 'identified';
      conn3.status = 'in-room';

      expect(service.getAuthenticatedCount()).toBe(2);
    });

    it('should return 0 when no authenticated connections', () => {
      service.createConnection(mockSocket);

      expect(service.getAuthenticatedCount()).toBe(0);
    });
  });

  describe('checkTimeouts', () => {
    it('should return IDs of timed out connections', () => {
      const conn1 = service.createConnection(mockSocket);
      const conn2 = service.createConnection(mockSocket);

      // 模拟 conn1 超时
      conn1.lastActivity = Date.now() - 60000;
      // conn2 保持活跃
      conn2.lastActivity = Date.now();

      const timedOut = service.checkTimeouts(30000);

      expect(timedOut).toContain(conn1.id);
      expect(timedOut).not.toContain(conn2.id);
    });

    it('should return empty array when no timeouts', () => {
      service.createConnection(mockSocket);

      const timedOut = service.checkTimeouts(60000);

      expect(timedOut).toHaveLength(0);
    });
  });

  describe('getAllConnections', () => {
    it('should return all connections as Map', () => {
      const conn1 = service.createConnection(mockSocket);
      const conn2 = service.createConnection(mockSocket);

      const all = service.getAllConnections();

      expect(all.size).toBe(2);
      expect(all.get(conn1.id)).toBe(conn1);
      expect(all.get(conn2.id)).toBe(conn2);
    });
  });
});
