import React, { useState } from 'react'
import { Card, Row, Col, Typography, Select, DatePicker, Space } from 'antd'
import { Line, Area, Column } from '@ant-design/plots'
import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'

const { Title } = Typography
const { RangePicker } = DatePicker

interface MetricsData {
  connections: Array<{ time: string; value: number; type: string }>
  cpu_usage: Array<{ time: string; value: number; node: string }>
  memory_usage: Array<{ time: string; value: number; node: string }>
  room_activity: Array<{ time: string; created: number; finished: number }>
  latency: Array<{ time: string; p50: number; p95: number; p99: number }>
}

const Monitoring: React.FC = () => {
  const [timeRange, setTimeRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([
    dayjs().subtract(1, 'hour'),
    dayjs()
  ])
  const [refreshInterval, setRefreshInterval] = useState(30000)

  const { data: metrics, isLoading } = useQuery({
    queryKey: ['metrics', timeRange[0].toISOString(), timeRange[1].toISOString()],
    queryFn: async () => {
      const response = await fetch(
        `/api/admin/metrics?from=${timeRange[0].toISOString()}&to=${timeRange[1].toISOString()}`
      )
      return response.json() as Promise<MetricsData>
    },
    refetchInterval: refreshInterval
  })

  // WebSocket 连接数图表配置
  const connectionsConfig = {
    data: metrics?.connections || [],
    xField: 'time',
    yField: 'value',
    seriesField: 'type',
    smooth: true,
    color: ['#1890ff', '#52c41a'],
    yAxis: {
      title: { text: '连接数' }
    },
    xAxis: {
      title: { text: '时间' }
    },
    legend: { position: 'top' as const }
  }

  // CPU 使用率图表配置
  const cpuConfig = {
    data: metrics?.cpu_usage || [],
    xField: 'time',
    yField: 'value',
    seriesField: 'node',
    smooth: true,
    yAxis: {
      title: { text: 'CPU 使用率 (%)' },
      max: 100
    },
    xAxis: {
      title: { text: '时间' }
    }
  }

  // 内存使用率图表配置
  const memoryConfig = {
    data: metrics?.memory_usage || [],
    xField: 'time',
    yField: 'value',
    seriesField: 'node',
    smooth: true,
    yAxis: {
      title: { text: '内存使用率 (%)' },
      max: 100
    },
    xAxis: {
      title: { text: '时间' }
    }
  }

  // 房间活动图表配置
  const roomActivityConfig = {
    data: metrics?.room_activity || [],
    xField: 'time',
    yField: ['created', 'finished'],
    color: ['#52c41a', '#ff4d4f'],
    columnStyle: {
      radius: [2, 2, 0, 0]
    },
    yAxis: {
      title: { text: '房间数量' }
    },
    xAxis: {
      title: { text: '时间' }
    },
    legend: { position: 'top' as const }
  }

  // 延迟监控图表配置
  const latencyConfig = {
    data: metrics?.latency || [],
    xField: 'time',
    yField: 'p95',
    smooth: true,
    color: '#722ed1',
    area: {
      style: {
        fill: 'l(270) 0:#ffffff 0.5:#722ed1 1:#722ed1',
        opacity: 0.3
      }
    },
    yAxis: {
      title: { text: '响应延迟 (ms)' }
    },
    xAxis: {
      title: { text: '时间' }
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={2}>监控面板</Title>
        <Space>
          <span>时间范围:</span>
          <RangePicker
            showTime
            value={timeRange}
            onChange={(dates) => dates && setTimeRange(dates as [dayjs.Dayjs, dayjs.Dayjs])}
          />
          <span>刷新间隔:</span>
          <Select
            value={refreshInterval}
            onChange={setRefreshInterval}
            style={{ width: 120 }}
          >
            <Select.Option value={10000}>10秒</Select.Option>
            <Select.Option value={30000}>30秒</Select.Option>
            <Select.Option value={60000}>1分钟</Select.Option>
            <Select.Option value={300000}>5分钟</Select.Option>
          </Select>
        </Space>
      </div>

      <Row gutter={[16, 16]}>
        <Col span={12}>
          <Card title="WebSocket 连接监控" loading={isLoading}>
            <Line {...connectionsConfig} height={250} />
          </Card>
        </Col>
        
        <Col span={12}>
          <Card title="响应延迟监控" loading={isLoading}>
            <Area {...latencyConfig} height={250} />
          </Card>
        </Col>
        
        <Col span={12}>
          <Card title="CPU 使用率监控" loading={isLoading}>
            <Line {...cpuConfig} height={250} />
          </Card>
        </Col>
        
        <Col span={12}>
          <Card title="内存使用率监控" loading={isLoading}>
            <Line {...memoryConfig} height={250} />
          </Card>
        </Col>
        
        <Col span={24}>
          <Card title="房间活动监控" loading={isLoading}>
            <Column {...roomActivityConfig} height={250} />
          </Card>
        </Col>
      </Row>
    </div>
  )
}

export default Monitoring