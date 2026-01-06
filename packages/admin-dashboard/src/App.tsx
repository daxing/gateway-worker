import React from 'react'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import { Layout } from 'antd'
import Sidebar from './components/Sidebar'
import Dashboard from './pages/Dashboard'
import GatewayManagement from './pages/GatewayManagement'
import WorkerManagement from './pages/WorkerManagement'
import RoomManagement from './pages/RoomManagement'
import Monitoring from './pages/Monitoring'

const { Content } = Layout

function App() {
  return (
    <Router>
      <Layout style={{ height: '100vh' }}>
        <Sidebar />
        <Layout>
          <Content style={{ margin: '16px', overflow: 'auto' }}>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/gateways" element={<GatewayManagement />} />
              <Route path="/workers" element={<WorkerManagement />} />
              <Route path="/rooms" element={<RoomManagement />} />
              <Route path="/monitoring" element={<Monitoring />} />
            </Routes>
          </Content>
        </Layout>
      </Layout>
    </Router>
  )
}

export default App