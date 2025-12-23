import React from 'react'
import { Table, Card, Tag, Button, Typography, Space, Badge, Progress } from 'antd'
import { ReloadOutlined, DeleteOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

const { Title } = Typography

interface Worker {
  id: string
  type: string
  status: 'active' | 'idle' | 'offline'
  current_rooms: number
  max_rooms: number
  cpu_usage: number
  memory_usage: number
  uptime: string
  last_seen: string
  tasks_processed: number
}

const WorkerManagement: React.FC = () => {
  const queryClient = useQueryClient()

  const { data: workers, isLoading } = useQuery({
    queryKey: ['workers'],
    queryFn: async () => {
      const response = await fetch('/api/admin/workers')
      if (!response.ok) {
        throw new Error('Failed to fetch workers')
      }
      const data = await response.json()
      return Array.isArray(data) ? data : [] as Worker[]
    },
    refetchInterval: 3000
  })

  const restartWorkerMutation = useMutation({
    mutationFn: async (workerId: string) => {
      const response = await fetch(`/api/admin/workers/${workerId}/restart`, {
        method: 'POST'
      })
      if (!response.ok) throw new Error('重启失败')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workers'] })
    }
  })

  const stopWorkerMutation = useMutation({
    mutationFn: async (workerId: string) => {
      const response = await fetch(`/api/admin/workers/${workerId}/stop`, {
        method: 'POST'
      })
      if (!response.ok) throw new Error('停止失败')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workers'] })
    }
  })

  const startWorkerMutation = useMutation({
    mutationFn: async (workerId: string) => {
      const response = await fetch(`/api/admin/workers/${workerId}/start`, {
        method: 'POST'
      })
      if (!response.ok) throw new Error('启动失败')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workers'] })
    }
  })

  const columns = [
    {
      title: 'Worker ID',
      dataIndex: 'id',
      key: 'id',
      width: 200,
    },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      render: (type: string) => <Tag color="blue">{type}</Tag>
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => {
        const statusMap = {
          active: { status: 'success', text: '活跃' },
          idle: { status: 'default', text: '空闲' },
          offline: { status: 'error', text: '离线' }
        }
        const config = statusMap[status as keyof typeof statusMap] || { status: 'default', text: status }
        return <Badge status={config.status as any} text={config.text} />
      }
    },
    {
      title: '房间负载',
      key: 'room_load',
      render: (_: any, record: Worker) => (
        <div>
          <div style={{ marginBottom: 4 }}>{record.current_rooms}/{record.max_rooms}</div>
          <Progress 
            percent={Math.round((record.current_rooms / record.max_rooms) * 100)} 
            size="small"
            status={record.current_rooms >= record.max_rooms ? 'exception' : 'active'}
          />
        </div>
      )
    },
    {
      title: 'CPU 使用率',
      dataIndex: 'cpu_usage',
      key: 'cpu_usage',
      render: (cpu: number) => (
        <div>
          <div style={{ marginBottom: 4 }}>{cpu.toFixed(1)}%</div>
          <Progress 
            percent={cpu} 
            size="small" 
            status={cpu > 80 ? 'exception' : 'active'}
            strokeColor={cpu > 80 ? '#ff4d4f' : '#52c41a'}
          />
        </div>
      )
    },
    {
      title: '内存使用率',
      dataIndex: 'memory_usage',
      key: 'memory_usage',
      render: (memory: number) => (
        <div>
          <div style={{ marginBottom: 4 }}>{memory.toFixed(1)}%</div>
          <Progress 
            percent={memory} 
            size="small" 
            status={memory > 80 ? 'exception' : 'active'}
            strokeColor={memory > 80 ? '#ff4d4f' : '#52c41a'}
          />
        </div>
      )
    },
    {
      title: '运行时间',
      dataIndex: 'uptime',
      key: 'uptime',
    },
    {
      title: '处理任务数',
      dataIndex: 'tasks_processed',
      key: 'tasks_processed',
      render: (tasks: number) => <Tag color="cyan">{tasks}</Tag>
    },
    {
      title: '最后心跳',
      dataIndex: 'last_seen',
      key: 'last_seen',
    },
    {
      title: '操作',
      key: 'action',
      width: 200,
      render: (_: any, record: Worker) => (
        <Space size="small">
          {record.status === 'offline' ? (
            <Button
              type="primary"
              size="small"
              icon={<PlayCircleOutlined />}
              loading={startWorkerMutation.isPending}
              onClick={() => startWorkerMutation.mutate(record.id)}
            >
              启动
            </Button>
          ) : (
            <Button
              type="primary"
              size="small"
              icon={<ReloadOutlined />}
              loading={restartWorkerMutation.isPending}
              onClick={() => restartWorkerMutation.mutate(record.id)}
            >
              重启
            </Button>
          )}
          <Button
            danger
            size="small"
            icon={<DeleteOutlined />}
            loading={stopWorkerMutation.isPending}
            onClick={() => stopWorkerMutation.mutate(record.id)}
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
        <Title level={2}>Worker 管理</Title>
        <Button 
          type="primary" 
          icon={<ReloadOutlined />}
          onClick={() => queryClient.invalidateQueries({ queryKey: ['workers'] })}
        >
          刷新
        </Button>
      </div>

      <Card>
        <Table
          columns={columns}
          dataSource={workers}
          loading={isLoading}
          rowKey="id"
          scroll={{ x: 1200 }}
          pagination={{
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `总共 ${total} 个 Worker`
          }}
        />
      </Card>
    </div>
  )
}

export default WorkerManagement