import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { createServer } from 'http';
import Redis from 'ioredis';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

// 配置
const REDIS_HOST = process.env.GW_REDIS_HOST || 'localhost';
const REDIS_PORT = parseInt(process.env.GW_REDIS_PORT || '6379');
const REDIS_PASSWORD = process.env.GW_REDIS_PASSWORD;
const SERVER_PORT = parseInt(process.env.GW_DASHBOARD_PORT || '5173');

// Redis 连接
const redis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
});

const redisSub = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  password: REDIS_PASSWORD,
});

// 中间件
app.use(cors());
app.use(express.json());

// WebSocket 连接管理
const clients = new Set<any>();

wss.on('connection', (ws) => {
  clients.add(ws);
  console.log('Client connected. Total clients:', clients.size);

  ws.on('close', () => {
    clients.delete(ws);
    console.log('Client disconnected. Total clients:', clients.size);
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
    clients.delete(ws);
  });
});

// 广播函数
function broadcast(type: string, data: any) {
  const message = JSON.stringify({ type, data });
  clients.forEach((client) => {
    if (client.readyState === 1) { // OPEN
      client.send(message);
    }
  });
}

// 订阅Redis事件
redisSub.psubscribe('gw:*', (err) => {
  if (err) {
    console.error('Failed to subscribe to Redis:', err);
  } else {
    console.log('Subscribed to Redis gw:* channels');
  }
});

redisSub.on('pmessage', (pattern, channel, message) => {
  // 实时推送更新到前端
  broadcast('redis-update', { channel, message });
});

// API 端点

// 获取系统统计
app.get('/api/stats', async (req, res) => {
  try {
    const [gatewayKeys, workerKeys, roomKeys] = await Promise.all([
      redis.keys('gw:gateway:*'),
      redis.keys('gw:worker:*'),
      redis.keys('gw:room:*:state')
    ]);

    // 获取gateway信息
    const gateways = await Promise.all(
      gatewayKeys.map(async (key) => {
        const data = await redis.hgetall(key);
        return {
          id: data.gatewayId || data.id,
          connections: parseInt(data.connectionCount || data.connections || '0'),
          status: data.status || 'online'
        };
      })
    );

    // 获取worker信息
    const workers = await Promise.all(
      workerKeys.map(async (key) => {
        const data = await redis.hgetall(key);
        return {
          id: data.workerId || data.id,
          rooms: parseInt(data.roomCount || data.rooms || '0'),
          status: data.status || 'online'
        };
      })
    );

    // 获取房间信息
    const rooms = await Promise.all(
      roomKeys.map(async (key) => {
        const data = await redis.hgetall(key);
        return {
          id: data.id,
          status: data.status,
          players: parseInt(data.players || '0')
        };
      })
    );

    const totalConnections = gateways.reduce((sum, gw) => sum + gw.connections, 0);
    const totalPlayers = rooms.reduce((sum, room) => sum + room.players, 0);
    const activeRooms = rooms.filter(r => r.status === 'playing').length;

    res.json({
      gateways: {
        total: gateways.length,
        online: gateways.filter(gw => gw.status === 'online').length,
        connections: totalConnections
      },
      workers: {
        total: workers.length,
        active: workers.filter(w => w.status === 'online').length,
        cpu_usage: 0, // TODO: 从metrics获取
        memory_usage: 0
      },
      rooms: {
        total: rooms.length,
        active: activeRooms,
        players: totalPlayers
      },
      redis: {
        connected: redis.status === 'ready',
        memory: '0MB', // TODO: 从info获取
        keys: gatewayKeys.length + workerKeys.length + roomKeys.length
      }
    });
  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// 获取所有Gateway
app.get('/api/admin/gateways', async (req, res) => {
  try {
    const keys = await redis.keys('gw:gateway:*');
    const gateways = await Promise.all(
      keys.map(async (key) => {
        const data = await redis.hgetall(key);
        const id = data.gatewayId || key.split(':')[2];
        return {
          id,
          host: data.host || 'localhost',
          port: parseInt(data.wsPort || data.port || '3000'),
          adminPort: parseInt(data.adminPort || '0'),
          status: data.status || 'online',
          connections: parseInt(data.connectionCount || data.connections || '0'),
          uptime: data.uptime || '0s',
          cpu_usage: 0,
          memory_usage: 0,
          last_seen: new Date(parseInt(data.lastHeartbeat || String(Date.now()))).toISOString()
        };
      })
    );
    res.json(gateways);
  } catch (error) {
    console.error('Error fetching gateways:', error);
    res.status(500).json({ error: 'Failed to fetch gateways' });
  }
});

// 获取所有Worker
app.get('/api/admin/workers', async (req, res) => {
  try {
    const keys = await redis.keys('gw:worker:*');
    const workers = await Promise.all(
      keys.map(async (key) => {
        const data = await redis.hgetall(key);
        const id = data.workerId || key.split(':')[2];
        return {
          id,
          type: data.gameTypes || 'unknown',
          status: data.status || 'active',
          current_rooms: parseInt(data.roomCount || data.rooms || '0'),
          max_rooms: parseInt(data.maxRooms || '100'),
          cpu_usage: 0,
          memory_usage: 0,
          uptime: data.uptime || '0s',
          tasks_processed: 0,
          last_seen: new Date(parseInt(data.lastHeartbeat || String(Date.now()))).toISOString()
        };
      })
    );
    res.json(workers);
  } catch (error) {
    console.error('Error fetching workers:', error);
    res.status(500).json({ error: 'Failed to fetch workers' });
  }
});

// 获取所有房间
app.get('/api/admin/rooms', async (req, res) => {
  try {
    const keys = await redis.keys('gw:room:*:state');
    const rooms = await Promise.all(
      keys.map(async (key) => {
        try {
          // 房间状态存储为 JSON string，不是 hash
          const dataStr = await redis.get(key);
          if (!dataStr) return null;
          
          const data = JSON.parse(dataStr);
          return {
            id: data.roomId || key.split(':')[2],
            type: data.gameType || 'unknown',
            status: data.status || 'waiting',
            players: parseInt(data.playerCount || '0'),
            max_players: parseInt(data.maxPlayers || '0'),
            worker_id: data.workerId || 'unknown',
            created_at: data.createdAt ? new Date(data.createdAt).toISOString() : new Date().toISOString(),
            updated_at: data.updatedAt ? new Date(data.updatedAt).toISOString() : new Date().toISOString()
          };
        } catch (err) {
          console.error(`Error parsing room ${key}:`, err);
          return null;
        }
      })
    );
    // 过滤掉解析失败的房间
    res.json(rooms.filter(room => room !== null));
  } catch (error) {
    console.error('Error fetching rooms:', error);
    res.status(500).json({ error: 'Failed to fetch rooms' });
  }
});

// 删除房间
app.delete('/api/admin/rooms/:id', async (req, res) => {
  try {
    const roomId = req.params.id;
    await redis.del(`gw:room:${roomId}`);
    
    // 通过pub/sub通知worker删除房间
    await redis.publish('gw:room:command', JSON.stringify({
      action: 'delete',
      roomId
    }));
    
    broadcast('room-deleted', { roomId });
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting room:', error);
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

// Gateway操作
app.post('/api/admin/gateways/:id/restart', async (req, res) => {
  try {
    const gatewayId = req.params.id;
    await redis.publish(`gw:gateway:${gatewayId}:command`, JSON.stringify({
      action: 'restart'
    }));
    res.json({ success: true });
  } catch (error) {
    console.error('Error restarting gateway:', error);
    res.status(500).json({ error: 'Failed to restart gateway' });
  }
});

app.post('/api/admin/gateways/:id/stop', async (req, res) => {
  try {
    const gatewayId = req.params.id;
    await redis.publish(`gw:gateway:${gatewayId}:command`, JSON.stringify({
      action: 'stop'
    }));
    res.json({ success: true });
  } catch (error) {
    console.error('Error stopping gateway:', error);
    res.status(500).json({ error: 'Failed to stop gateway' });
  }
});

// Worker操作
app.post('/api/admin/workers/:id/restart', async (req, res) => {
  try {
    const workerId = req.params.id;
    await redis.publish(`gw:worker:${workerId}:command`, JSON.stringify({
      action: 'restart'
    }));
    res.json({ success: true });
  } catch (error) {
    console.error('Error restarting worker:', error);
    res.status(500).json({ error: 'Failed to restart worker' });
  }
});

app.post('/api/admin/workers/:id/stop', async (req, res) => {
  try {
    const workerId = req.params.id;
    await redis.publish(`gw:worker:${workerId}:command`, JSON.stringify({
      action: 'stop'
    }));
    res.json({ success: true });
  } catch (error) {
    console.error('Error stopping worker:', error);
    res.status(500).json({ error: 'Failed to stop worker' });
  }
});

// 监控指标（简化版）
app.get('/api/admin/metrics', async (req, res) => {
  try {
    // TODO: 实现基于Redis的监控指标存储和查询
    res.json({
      connections: [],
      cpu_usage: [],
      memory_usage: [],
      room_activity: [],
      latency: []
    });
  } catch (error) {
    console.error('Error fetching metrics:', error);
    res.status(500).json({ error: 'Failed to fetch metrics' });
  }
});

// 启动服务器
server.listen(SERVER_PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║  🎯 Admin Dashboard Backend Started                        ║
╠════════════════════════════════════════════════════════════╣
║  HTTP Server:  http://localhost:${String(SERVER_PORT).padEnd(31)}║
║  WebSocket:    ws://localhost:${String(SERVER_PORT).padEnd(33)}║
║  Redis:        ${REDIS_HOST}:${String(REDIS_PORT).padEnd(37)}║
╠════════════════════════════════════════════════════════════╣
║  所有数据通过 Redis 动态获取                                ║
║  使用 WebSocket 实时推送更新                                ║
╚════════════════════════════════════════════════════════════╝
  `);
});

// 优雅关闭
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  redis.disconnect();
  redisSub.disconnect();
  server.close();
  process.exit(0);
});