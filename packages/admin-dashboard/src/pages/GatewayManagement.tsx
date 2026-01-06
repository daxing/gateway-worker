import React from 'react'
import { Table, Card, Tag, Button, Typography, Space, Badge } from 'antd'
import { ReloadOutlined, DeleteOutlined } from '@ant-design/icons'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

const { Title } = Typography

interface Gateway {
  id: string
  host: string
  port: number
  status: 'online' | 'offline'
  connections: number
  uptime: string
  cpu_usage: number
  memory_usage: number
  last_seen: string
}

const GatewayManagement: React.FC = () => {
  const queryClient = useQueryClient()

  const { data: gateways, isLoading } = useQuery({
    queryKey: ['gateways'],
    queryFn: async () => {
      const response = await fetch('/api/admin/gateways')
      if (!response.ok) {
        throw new Error('Failed to fetch gateways')
      }
      const data = await response.json()
      return Array.isArray(data) ? data : [] as Gateway[]
    },
    refetchInterval: 3000
  })

  const restartGatewayMutation = useMutation({
    mutationFn: async (gatewayId: string) => {
      const response = await fetch(`/api/admin/gateways/${gatewayId}/restart`, {
        method: 'POST'
      })
      if (!response.ok) throw new Error('重启失败')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gateways'] })
    }
  })

  const stopGatewayMutation = useMutation({
    mutationFn: async (gatewayId: string) => {
      const response = await fetch(`/api/admin/gateways/${gatewayId}/stop`, {
        method: 'POST'
      })
      if (!response.ok) throw new Error('停止失败')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gateways'] })
    }
  })

  const columns = [
    {
      title: 'Gateway ID',
      dataIndex: 'id',
      key: 'id',
    },
    {
      title: '地址',
      key: 'address',
      render: (_: any, record: Gateway) => `${record.host}:${record.port}`
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <Badge 
          status={status === 'online' ? 'success' : 'error'} 
          text={status === 'online' ? '在线' : '离线'} 
        />
      )
    },
    {
      title: '连接数',
      dataIndex: 'connections',
      key: 'connections',
      render: (connections: number) => (
        <Tag color={connections > 0 ? 'green' : 'default'}>{connections}</Tag>
      )
    },
    {
      title: '运行时间',
      dataIndex: 'uptime',
      key: 'uptime',
    },
    {
      title: 'CPU',
      dataIndex: 'cpu_usage',
      key: 'cpu_usage',
      render: (cpu: number) => `${cpu.toFixed(1)}%`
    },
    {
      title: '内存',
      dataIndex: 'memory_usage',
      key: 'memory_usage',
      render: (memory: number) => `${memory.toFixed(1)}%`
    },
    {
      title: '最后心跳',
      dataIndex: 'last_seen',
      key: 'last_seen',
    },
    {
      title: '操作',
      key: 'action',
      render: (_: any, record: Gateway) => (
        <Space>
          <Button
            type="primary"
            size="small"
            icon={<ReloadOutlined />}
            loading={restartGatewayMutation.isPending}
            onClick={() => restartGatewayMutation.mutate(record.id)}
          >
            重启
          </Button>
          <Button
            danger
            size="small"
            icon={<DeleteOutlined />}
            loading={stopGatewayMutation.isPending}
            onClick={() => stopGatewayMutation.mutate(record.id)}
          >
            停止
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={2}>Gateway 管理</Title>
        <Button 
          type="primary" 
          icon={<ReloadOutlined />}
          onClick={() => queryClient.invalidateQueries({ queryKey: ['gateways'] })}
        >
          刷新
        </Button>
      </div>

      <Card>
        <Table
          columns={columns}
          dataSource={gateways}
          loading={isLoading}
          rowKey="id"
          pagination={{
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `总共 ${total} 个 Gateway`
          }}
        />
      </Card>
    </div>
  )
}

export default GatewayManagement