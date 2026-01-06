import React, { useEffect, useState } from 'react'
import { Card, Row, Col, Statistic, Badge, Progress, Typography } from 'antd'
import { CloudServerOutlined, ClusterOutlined, HomeOutlined, UsergroupAddOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'

const { Title } = Typography

interface SystemStats {
  gateways: {
    total: number
    online: number
    connections: number
  }
  workers: {
    total: number
    active: number
    cpu_usage: number
    memory_usage: number
  }
  rooms: {
    total: number
    active: number
    players: number
  }
  redis: {
    connected: boolean
    memory: string
    keys: number
  }
}

const Dashboard: React.FC = () => {
  const { data: stats, isLoading } = useQuery({
    queryKey: ['system-stats'],
    queryFn: async () => {
      // 这里需要调用实际的 API
      const response = await fetch('/api/admin/stats')
      return response.json() as Promise<SystemStats>
    },
    refetchInterval: 5000, // 每5秒刷新一次
    initialData: {
      gateways: { total: 0, online: 0, connections: 0 },
      workers: { total: 0, active: 0, cpu_usage: 0, memory_usage: 0 },
      rooms: { total: 0, active: 0, players: 0 },
      redis: { connected: false, memory: '0MB', keys: 0 }
    }
  })

  return (
    <div>
      <Title level={2}>系统概览</Title>
      
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col span={6}>
          <Card>
            <Statistic
              title="Gateway 节点"
              value={stats.gateways.online}
              suffix={`/ ${stats.gateways.total}`}
              prefix={<CloudServerOutlined />}
              valueStyle={{ 
                color: stats.gateways.online === stats.gateways.total ? '#3f8600' : '#cf1322' 
              }}
            />
            <div style={{ marginTop: 8 }}>
              <Badge 
                status={stats.gateways.online > 0 ? 'success' : 'error'} 
                text={`${stats.gateways.connections} 个连接`}
              />
            </div>
          </Card>
        </Col>
        
        <Col span={6}>
          <Card>
            <Statistic
              title="Worker 节点"
              value={stats.workers.active}
              suffix={`/ ${stats.workers.total}`}
              prefix={<ClusterOutlined />}
              valueStyle={{
                color: stats.workers.active === stats.workers.total ? '#3f8600' : '#cf1322'
              }}
            />
            <div style={{ marginTop: 8 }}>
              <Progress 
                percent={stats.workers.cpu_usage} 
                size="small" 
                format={(percent) => `CPU: ${percent}%`}
              />
            </div>
          </Card>
        </Col>
        
        <Col span={6}>
          <Card>
            <Statistic
              title="活跃房间"
              value={stats.rooms.active}
              suffix={`/ ${stats.rooms.total}`}
              prefix={<HomeOutlined />}
              valueStyle={{ color: '#1890ff' }}
            />
            <div style={{ marginTop: 8 }}>
              <Badge 
                status="processing" 
                text={`${stats.rooms.players} 个玩家`}
              />
            </div>
          </Card>
        </Col>
        
        <Col span={6}>
          <Card>
            <Statistic
              title="Redis 状态"
              value={stats.redis.keys}
              suffix="keys"
              prefix={<UsergroupAddOutlined />}
              valueStyle={{
                color: stats.redis.connected ? '#3f8600' : '#cf1322'
              }}
            />
            <div style={{ marginTop: 8 }}>
              <Badge 
                status={stats.redis.connected ? 'success' : 'error'} 
                text={stats.redis.memory}
              />
            </div>
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col span={12}>
          <Card title="系统资源使用">
            <div style={{ marginBottom: 16 }}>
              <div style={{ marginBottom: 8 }}>CPU 使用率</div>
              <Progress percent={stats.workers.cpu_usage} status="active" />
            </div>
            <div>
              <div style={{ marginBottom: 8 }}>内存使用率</div>
              <Progress percent={stats.workers.memory_usage} status="active" />
            </div>
          </Card>
        </Col>
        
        <Col span={12}>
          <Card title="实时状态">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Gateway 服务</span>
                <Badge status={stats.gateways.online > 0 ? 'success' : 'error'} 
                       text={stats.gateways.online > 0 ? '运行中' : '离线'} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Worker 服务</span>
                <Badge status={stats.workers.active > 0 ? 'success' : 'error'} 
                       text={stats.workers.active > 0 ? '运行中' : '离线'} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Redis 连接</span>
                <Badge status={stats.redis.connected ? 'success' : 'error'} 
                       text={stats.redis.connected ? '已连接' : '断开'} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>游戏服务</span>
                <Badge status={stats.rooms.active > 0 ? 'success' : 'default'} 
                       text={stats.rooms.active > 0 ? '活跃' : '空闲'} />
              </div>
            </div>
          </Card>
        </Col>
      </Row>
    </div>
  )
}

export default Dashboard