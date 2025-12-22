import React from 'react'
import { Layout, Menu } from 'antd'
import {
  DashboardOutlined,
  CloudServerOutlined,
  ClusterOutlined,
  HomeOutlined,
  BarChartOutlined
} from '@ant-design/icons'
import { useNavigate, useLocation } from 'react-router-dom'

const { Sider } = Layout

const Sidebar: React.FC = () => {
  const navigate = useNavigate()
  const location = useLocation()

  const menuItems = [
    {
      key: '/',
      icon: <DashboardOutlined />,
      label: '总览'
    },
    {
      key: '/gateways',
      icon: <CloudServerOutlined />,
      label: 'Gateway 管理'
    },
    {
      key: '/workers',
      icon: <ClusterOutlined />,
      label: 'Worker 管理'
    },
    {
      key: '/rooms',
      icon: <HomeOutlined />,
      label: '房间管理'
    },
    {
      key: '/monitoring',
      icon: <BarChartOutlined />,
      label: '监控面板'
    }
  ]

  return (
    <Sider width={200} theme="dark">
      <div style={{ 
        height: 32, 
        margin: 16, 
        color: '#fff',
        textAlign: 'center',
        fontSize: '18px',
        fontWeight: 'bold'
      }}>
        Admin 后台
      </div>
      <Menu
        mode="inline"
        theme="dark"
        selectedKeys={[location.pathname]}
        items={menuItems}
        onClick={({ key }) => navigate(key)}
      />
    </Sider>
  )
}

export default Sidebar