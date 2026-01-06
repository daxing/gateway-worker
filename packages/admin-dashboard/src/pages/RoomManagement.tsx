import React from 'react'
import { Table, Card, Tag, Button, Typography, Space, Badge, Modal } from 'antd'
import { ReloadOutlined, DeleteOutlined, EyeOutlined, ExclamationCircleOutlined } from '@ant-design/icons'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

const { Title } = Typography
const { confirm } = Modal

interface Room {
  id: string
  type: string
  status: 'waiting' | 'playing' | 'finished'
  players: number
  max_players: number
  worker_id: string
  created_at: string
  updated_at: string
  game_state?: any
}

const RoomManagement: React.FC = () => {
  const queryClient = useQueryClient()

  const { data: rooms, isLoading } = useQuery({
    queryKey: ['rooms'],
    queryFn: async () => {
      const response = await fetch('/api/admin/rooms')
      if (!response.ok) {
        throw new Error('Failed to fetch rooms')
      }
      const data = await response.json()
      // 确保返回的是数组
      return Array.isArray(data) ? data : [] as Room[]
    },
    refetchInterval: 3000
  })

  const deleteRoomMutation = useMutation({
    mutationFn: async (roomId: string) => {
      const response = await fetch(`/api/admin/rooms/${roomId}`, {
        method: 'DELETE'
      })
      if (!response.ok) throw new Error('删除房间失败')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rooms'] })
    }
  })

  const showRoomDetails = (room: Room) => {
    Modal.info({
      title: `房间详情 - ${room.id}`,
      width: 600,
      content: (
        <div>
          <p><strong>房间 ID:</strong> {room.id}</p>
          <p><strong>游戏类型:</strong> {room.type}</p>
          <p><strong>状态:</strong> {room.status}</p>
          <p><strong>玩家数量:</strong> {room.players}/{room.max_players}</p>
          <p><strong>处理 Worker:</strong> {room.worker_id}</p>
          <p><strong>创建时间:</strong> {room.created_at}</p>
          <p><strong>更新时间:</strong> {room.updated_at}</p>
          {room.game_state && (
            <div>
              <strong>游戏状态:</strong>
              <pre style={{ 
                background: '#f5f5f5', 
                padding: '8px', 
                borderRadius: '4px',
                marginTop: '8px',
                maxHeight: '200px',
                overflow: 'auto'
              }}>
                {JSON.stringify(room.game_state, null, 2)}
              </pre>
            </div>
          )}
        </div>
      ),
    })
  }

  const handleDeleteRoom = (room: Room) => {
    confirm({
      title: '确认删除房间',
      icon: <ExclamationCircleOutlined />,
      content: `确定要删除房间 "${room.id}" 吗？这将踢出所有玩家。`,
      okText: '确认删除',
      okType: 'danger',
      cancelText: '取消',
      onOk() {
        deleteRoomMutation.mutate(room.id)
      },
    })
  }

  const columns = [
    {
      title: '房间 ID',
      dataIndex: 'id',
      key: 'id',
      width: 200,
    },
    {
      title: '游戏类型',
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
          waiting: { status: 'default', text: '等待中', color: 'orange' },
          playing: { status: 'processing', text: '游戏中', color: 'green' },
          finished: { status: 'success', text: '已结束', color: 'blue' }
        }
        const config = statusMap[status as keyof typeof statusMap] || { status: 'default', text: status, color: 'default' }
        return <Tag color={config.color}>{config.text}</Tag>
      }
    },
    {
      title: '玩家数量',
      key: 'players',
      render: (_: any, record: Room) => (
        <div>
          <Tag color={record.players === record.max_players ? 'red' : 'green'}>
            {record.players}/{record.max_players}
          </Tag>
        </div>
      )
    },
    {
      title: '处理 Worker',
      dataIndex: 'worker_id',
      key: 'worker_id',
      render: (workerId: string) => <Tag color="purple">{workerId}</Tag>
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
    },
    {
      title: '最后活动',
      dataIndex: 'updated_at',
      key: 'updated_at',
    },
    {
      title: '操作',
      key: 'action',
      width: 160,
      render: (_: any, record: Room) => (
        <Space size="small">
          <Button
            type="primary"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => showRoomDetails(record)}
          >
            详情
          </Button>
          <Button
            danger
            size="small"
            icon={<DeleteOutlined />}
            loading={deleteRoomMutation.isPending}
            onClick={() => handleDeleteRoom(record)}
          >
            删除
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={2}>房间管理</Title>
        <Button 
          type="primary" 
          icon={<ReloadOutlined />}
          onClick={() => queryClient.invalidateQueries({ queryKey: ['rooms'] })}
        >
          刷新
        </Button>
      </div>

      <Card>
        <Table
          columns={columns}
          dataSource={rooms}
          loading={isLoading}
          rowKey="id"
          scroll={{ x: 1000 }}
          pagination={{
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total) => `总共 ${total} 个房间`
          }}
        />
      </Card>
    </div>
  )
}

export default RoomManagement