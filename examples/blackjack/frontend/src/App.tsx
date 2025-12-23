import React, { useState, useEffect, useCallback } from 'react'
import { Card as AntCard, Button, Input, Space, message, Badge, Statistic } from 'antd'
import styled from 'styled-components'

// VSCode 端口转发友好的配置
const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:27100/ws'

// Message IDs
const MessageId = {
  AUTH_REQ: 1001,
  AUTH_RES: 1002,
  HEARTBEAT: 1003,
  HEARTBEAT_ACK: 1004,
  LEAVE_ROOM_REQ: 2005,
  LEAVE_ROOM_RES: 2006,
  JOIN_OR_CREATE_REQ: 2009,
  JOIN_OR_CREATE_RES: 2010,
  STATE_FULL: 4001,
  PLAYER_JOINED: 4003,
  PLAYER_LEFT: 4004,
  SYSTEM_MESSAGE: 4099,
}

const BlackjackMessageId = {
  BET: 3101,
  BET_RES: 3102,
  HIT: 3103,
  STAND: 3104,
  DOUBLE: 3105,
  RESULT: 3113,
  STATE: 3114,
}

interface Card {
  suit: string
  rank: string
  hidden?: boolean
}

interface Hand {
  cards: Card[]
  bet: number
  score: number
  status?: string
}

interface Player {
  userId: string
  nickname: string
  chips: number
  hands: Hand[]
  currentHandIndex: number
  seatIndex: number
}

interface GameState {
  phase: string
  players: Player[]
  dealer: {
    cards: Card[]
    score: number
  }
  currentPlayerIndex: number
  minBet: number
  maxBet: number
  phaseTimeLeft?: number // 服务器发送的剩余时间（秒）
  phaseStartTime?: number // 阶段开始时间戳（毫秒）
}

// 游戏阶段指示器组件
interface GamePhaseIndicatorProps {
  gameState: GameState
  isMyTurn: boolean
  myUserId: string
}

const PhaseIndicatorContainer = styled.div`
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 8px;
  padding: 12px;
  margin: 10px 0;
  color: white;
  text-align: center;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
`

const PhaseTitle = styled.div`
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 4px;
`

const PhaseDescription = styled.div`
  font-size: 12px;
  opacity: 0.9;
  line-height: 1.4;
`

// 倒计时组件
interface CountdownTimerProps {
  gameState: GameState
  isMyTurn: boolean
}

const CountdownContainer = styled.div`
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  padding: 2px 6px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 12px;
  font-size: 12px;
`

const CountdownTimer: React.FC<CountdownTimerProps> = ({ gameState, isMyTurn }) => {
  const [timeLeft, setTimeLeft] = useState(0)
  
  useEffect(() => {
    // 如果服务器提供了准确的剩余时间，使用服务器时间
    if (gameState.phaseTimeLeft !== undefined) {
      setTimeLeft(gameState.phaseTimeLeft)
      
      const timer = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(timer)
            return 0
          }
          return prev - 1
        })
      }, 1000)
      
      return () => clearInterval(timer)
    } else {
      // fallback: 使用本地估算时间
      let duration = 0
      
      switch (gameState.phase) {
        case 'betting':
          duration = 30
          break
        case 'playing':
          duration = isMyTurn ? 20 : 20
          break
        case 'dealing':
          duration = 3
          break
        case 'dealer-turn':
          duration = 5
          break
        case 'settling':
          duration = 3
          break
        default:
          duration = 0
      }
      
      if (duration > 0) {
        setTimeLeft(duration)
        const timer = setInterval(() => {
          setTimeLeft(prev => {
            if (prev <= 1) {
              clearInterval(timer)
              return 0
            }
            return prev - 1
          })
        }, 1000)
        
        return () => clearInterval(timer)
      } else {
        setTimeLeft(0)
      }
    }
  }, [gameState.phase, gameState.phaseTimeLeft, isMyTurn])
  
  if (timeLeft <= 0) return null
  
  return (
    <CountdownContainer>
      ⏱️ {timeLeft}s
    </CountdownContainer>
  )
}

const GamePhaseIndicator: React.FC<GamePhaseIndicatorProps> = ({ gameState, isMyTurn, myUserId }) => {
  const getPhaseInfo = () => {
    const { phase, currentPlayerIndex, players } = gameState
    const currentPlayer = currentPlayerIndex >= 0 ? players[currentPlayerIndex] : null
    
    switch (phase) {
      case 'waiting':
        return {
          title: '🎮 等待玩家',
          description: '等待更多玩家加入游戏...',
          color: '#52c41a'
        }
      
      case 'betting':
        const playersWithBets = players.filter(p => p.hands.length > 0 && p.hands[0].bet > 0)
        const totalPlayers = players.length
        return {
          title: '💰 下注阶段',
          description: `请下注 (${gameState.minBet}-${gameState.maxBet} 筹码)\n已下注: ${playersWithBets.length}/${totalPlayers} 玩家`,
          color: '#faad14'
        }
      
      case 'dealing':
        return {
          title: '🎴 发牌阶段',
          description: '正在发牌，请稍等...',
          color: '#1890ff'
        }
      
      case 'playing':
        if (currentPlayer) {
          const isMe = currentPlayer.userId === myUserId
          return {
            title: isMe ? '🎯 您的回合' : `⏳ ${currentPlayer.nickname} 的回合`,
            description: isMe 
              ? '请选择操作：要牌、停牌或加倍下注'
              : `等待 ${currentPlayer.nickname} 选择操作...`,
            color: isMe ? '#f5222d' : '#722ed1'
          }
        }
        return {
          title: '🎲 游戏进行中',
          description: '玩家行动阶段',
          color: '#722ed1'
        }
      
      case 'dealer-turn':
        return {
          title: '🤖 庄家回合',
          description: '庄家正在行动，请稍等...',
          color: '#13c2c2'
        }
      
      case 'settling':
        return {
          title: '🏆 结算阶段',
          description: '正在计算游戏结果...',
          color: '#eb2f96'
        }
      
      default:
        return {
          title: '🎰 游戏中',
          description: `当前阶段: ${phase}`,
          color: '#595959'
        }
    }
  }

  const phaseInfo = getPhaseInfo()
  
  return (
    <PhaseIndicatorContainer style={{ backgroundColor: phaseInfo.color }}>
      <PhaseTitle>
        {phaseInfo.title}
        <CountdownTimer gameState={gameState} isMyTurn={isMyTurn} />
      </PhaseTitle>
      <PhaseDescription style={{ whiteSpace: 'pre-line' }}>
        {phaseInfo.description}
      </PhaseDescription>
    </PhaseIndicatorContainer>
  )
}

const Container = styled.div`
  min-height: 100vh;
  background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
`

const GameTable = styled.div`
  background: #0a5f0a;
  border-radius: 200px;
  padding: 60px;
  margin: 20px;
  min-width: 800px;
  min-height: 500px;
  border: 8px solid #8b4513;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
  position: relative;
`

const DealerArea = styled.div`
  text-align: center;
  margin-bottom: 60px;
`

const PlayersArea = styled.div`
  display: flex;
  justify-content: space-around;
  flex-wrap: wrap;
`

const PlayerBox = styled.div<{ $isActive?: boolean }>`
  background: ${props => props.$isActive ? 'rgba(255, 215, 0, 0.2)' : 'rgba(0, 0, 0, 0.3)'};
  border: 3px solid ${props => props.$isActive ? '#ffd700' : '#666'};
  border-radius: 15px;
  padding: 20px;
  margin: 10px;
  min-width: 200px;
  position: relative;
`

const CardsDisplay = styled.div`
  display: flex;
  gap: -30px;
  justify-content: center;
  margin: 15px 0;
`

const CardElement = styled.div`
  width: 80px;
  height: 110px;
  background: white;
  border-radius: 8px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: bold;
  margin: 0 -15px;
  
  &:hover {
    transform: translateY(-5px);
  }
`

const ControlPanel = styled(AntCard)`
  margin-top: 20px;
  max-width: 600px;
  width: 100%;
`

function App() {
  const [ws, setWs] = useState<WebSocket | null>(null)
  const [connected, setConnected] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [inRoom, setInRoom] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  
  const [nickname, setNickname] = useState('')
  const [roomId, setRoomId] = useState('blackjack-room-1')
  const [betAmount, setBetAmount] = useState(50)
  
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [myUserId, setMyUserId] = useState<string>('')
  const [seq, setSeq] = useState(0)

  useEffect(() => {
    let socket: WebSocket | null = null
    let mounted = true
    let cleaned = false
    let heartbeatTimer: number | null = null
    
    // 心跳发送函数
    const sendHeartbeat = () => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ 
            msgId: MessageId.HEARTBEAT, 
            payload: { timestamp: Date.now() } 
          }))
          console.debug('Heartbeat sent')
        } catch (e) {
          console.error('Failed to send heartbeat:', e)
        }
      }
    }
    
    // 延迟连接，避免 React Strict Mode 的重复 mount 问题
    const connectTimer = setTimeout(() => {
      if (!mounted || cleaned) return
      
      console.log('Initializing WebSocket connection...')
      socket = new WebSocket(WS_URL)
      
      socket.onopen = () => {
        // 严格检查：如果组件已卸载或已清理，立即关闭连接
        if (!mounted || cleaned || !socket) {
          console.log('Connection opened but component unmounted, closing...')
          socket?.close(1000, 'component-unmount')
          return
        }
        console.log('Connected to server')
        setConnected(true)
        setWs(socket)
        message.success('已连接到服务器')
        
        // 启动心跳（客户端主动发送），间隔可通过 Vite 环境变量配置
        // 默认20秒发送一次心跳，服务器90秒超时
        const interval = Number(import.meta.env.VITE_HEARTBEAT_INTERVAL) || 20000
        heartbeatTimer = window.setInterval(sendHeartbeat, interval)
        console.log(`Heartbeat timer started with interval: ${interval}ms`)
      }
      
      socket.onmessage = (event) => {
        if (!mounted || cleaned) return
        try {
          const msg = JSON.parse(event.data)
          handleMessage(msg)
        } catch (e) {
          console.error('Failed to parse message:', e)
        }
      }
      
      socket.onerror = (error) => {
        console.error('WebSocket error:', error)
        // 只在已连接后才显示错误消息
        if (socket?.readyState === WebSocket.OPEN && mounted && !cleaned) {
          message.error('连接错误')
        }
      }
      
      socket.onclose = (event) => {
        if (!mounted || cleaned) return
        console.log('Disconnected from server', event.code, event.reason)
        setConnected(false)
        setWs(null)
        setAuthenticated(false)
        setInRoom(false)
        
        // 检查断开原因
        if (event.reason === 'duplicate-login') {
          message.error('检测到重复登录，连接已被服务器关闭')
        } else if (event.reason === 'component-unmount') {
          // 组件卸载导致的关闭，不显示消息
          return
        } else if (event.code === 1000) {
          // 1000 是正常关闭
          message.warning('已断开连接')
        } else if (!reconnecting) {
          // 异常断开，尝试重连
          message.warning('连接已断开，5秒后尝试重连...')
          setReconnecting(true)
          setTimeout(() => {
            if (mounted && !cleaned) {
              setReconnecting(false)
              window.location.reload()
            }
          }, 5000)
        }
      }
    }, 200)
    
    return () => {
      mounted = false
      cleaned = true
      clearTimeout(connectTimer)
      if (heartbeatTimer !== null) {
        clearInterval(heartbeatTimer)
        heartbeatTimer = null
        console.log('Heartbeat timer cleared')
      }
      if (socket) {
        console.log('Cleaning up WebSocket connection, state:', socket.readyState)
        // 立即关闭连接，不管什么状态
        try {
          socket.close(1000, 'component-unmount')
        } catch (e) {
          console.error('Error closing socket:', e)
        }
        socket = null
      }
    }
  }, [])

  const send = useCallback((msgId: number, payload: any) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      setSeq(s => {
        const newSeq = s + 1
        ws.send(JSON.stringify({ msgId, payload, seq: newSeq }))
        return newSeq
      })
    }
  }, [ws])

  const handleMessage = (msg: any) => {
    console.log('Received message:', msg.msgId, msg.payload)
    
    switch (msg.msgId) {
      case MessageId.HEARTBEAT:
        // 服务器主动发送心跳（如果服务器实现了主动心跳）
        // 立即回复心跳应答
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ msgId: MessageId.HEARTBEAT_ACK, payload: {} }))
        }
        break

      case MessageId.HEARTBEAT_ACK:
        // 收到服务器对我们心跳的确认
        console.debug('Heartbeat acknowledged by server')
        break
        
      case MessageId.AUTH_RES:
        if (msg.payload.success) {
          // 防止重复处理认证成功消息
          if (!authenticated) {
            setMyUserId(msg.payload.userId)
            setAuthenticated(true)
            message.success(`认证成功: ${msg.payload.userId}`)
          }
        } else {
          message.error(`认证失败: ${msg.payload.error}`)
        }
        break
        
      case MessageId.JOIN_OR_CREATE_RES:
        console.log('JOIN_OR_CREATE_RES received:', msg.payload)
        if (msg.payload.success) {
          setInRoom(true)
          message.success('已加入房间')
        } else {
          const errorMsg = msg.payload.reason || msg.payload.error || 'Unknown error'
          message.error(`加入房间失败: ${errorMsg}`)
        }
        break
      
      case MessageId.LEAVE_ROOM_RES:
        console.log('LEAVE_ROOM_RES received:', msg.payload)
        if (msg.payload.success) {
          setInRoom(false)
          setGameState(null)
          message.success('已离开房间')
        } else {
          const errorMsg = msg.payload.error || 'Unknown error'
          message.error(`离开房间失败: ${errorMsg}`)
        }
        break
        
      case MessageId.STATE_FULL:
      case BlackjackMessageId.STATE:
        // 框架和游戏都可能发送状态更新
        setGameState(msg.payload)
        break
        
      case MessageId.PLAYER_JOINED:
        console.log('Player joined:', msg.payload)
        message.info(`${msg.payload.nickname || msg.payload.userId} 加入了房间`)
        break
        
      case MessageId.PLAYER_LEFT:
        console.log('Player left:', msg.payload)
        // 如果是自己离开，前端已经在LEAVE_ROOM_RES中处理
        if (msg.payload.userId !== myUserId) {
          message.info(`${msg.payload.nickname || msg.payload.userId} 离开了房间`)
          // 游戏状态会在后续的STATE消息中更新，不需要手动处理
        }
        break

      case BlackjackMessageId.RESULT:
        console.log('Game result:', msg.payload)
        // 简单展示结算摘要
        if (msg.payload && msg.payload.settlements) {
          const summary = msg.payload.settlements
            .map((s: any) => `${s.userId}: ${s.result} (${s.winAmount >= 0 ? '+' : ''}${s.winAmount})`)
            .join('； ')
          message.info(`本局结算：${summary}`)
        }
        break
        
      case BlackjackMessageId.BET_RES:
        if (msg.payload.success) {
          message.success('下注成功')
        } else {
          message.error(`下注失败: ${msg.payload.error}`)
        }
        break
      
      case MessageId.SYSTEM_MESSAGE:
        // 处理系统消息
        if (msg.payload.type === 'warning') {
          message.warning(msg.payload.message)
        } else if (msg.payload.type === 'info') {
          message.info(msg.payload.message)
        } else if (msg.payload.type === 'error') {
          message.error(msg.payload.message)
        } else {
          message.info(msg.payload.message)
        }
        break
    }
  }

  const handleLogin = () => {
    if (!nickname.trim()) {
      message.warning('请输入昵称')
      return
    }
    // 防止重复登录：如果已经在认证中或已认证，不再发送
    if (authenticated) {
      message.info('已经登录')
      return
    }
    send(MessageId.AUTH_REQ, { token: `player_${nickname}` })
  }

  const handleJoinRoom = () => {
    send(MessageId.JOIN_OR_CREATE_REQ, {
      roomId,
      gameType: 'blackjack',
      maxPlayers: 4,
      config: { nickname }
    })
  }

  const handleBet = () => {
    send(BlackjackMessageId.BET, { amount: betAmount })
  }

  const handleHit = () => {
    send(BlackjackMessageId.HIT, {})
  }

  const handleStand = () => {
    send(BlackjackMessageId.STAND, {})
  }

  const handleLeaveRoom = () => {
    send(MessageId.LEAVE_ROOM_REQ, { roomId })
  }

  const renderCard = (card: Card, index: number) => {
    if (card.hidden) {
      return (
        <CardElement key={index} style={{ background: '#2c3e50' }}>
          <div style={{ color: 'white', fontSize: '40px' }}>🂠</div>
        </CardElement>
      )
    }
    
    const suitSymbols: { [key: string]: string } = {
      hearts: '♥️',
      diamonds: '♦️',
      clubs: '♣️',
      spades: '♠️'
    }
    
    const color = (card.suit === 'hearts' || card.suit === 'diamonds') ? '#e74c3c' : '#2c3e50'
    
    return (
      <CardElement key={index}>
        <div style={{ color, fontSize: '14px' }}>{card.rank}</div>
        <div style={{ fontSize: '36px' }}>{suitSymbols[card.suit]}</div>
      </CardElement>
    )
  }

  const myPlayer = gameState?.players.find(p => p.userId === myUserId)
  const isMyTurn = gameState && myPlayer && 
    gameState.currentPlayerIndex === gameState.players.indexOf(myPlayer)

  return (
    <Container>
      <h1 style={{ color: 'white', textShadow: '2px 2px 4px rgba(0,0,0,0.5)' }}>
        🎰 Blackjack 21点游戏
      </h1>
      
      <Badge.Ribbon 
        text={reconnecting ? '重连中...' : (connected ? '在线' : '离线')} 
        color={reconnecting ? 'orange' : (connected ? 'green' : 'red')}
      >
        <ControlPanel title="游戏控制">
          {!authenticated ? (
            <Space.Compact style={{ width: '100%' }}>
              <Input
                placeholder="输入昵称"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onPressEnter={handleLogin}
              />
              <Button type="primary" onClick={handleLogin} disabled={!connected}>
                登录
              </Button>
            </Space.Compact>
          ) : !inRoom ? (
            <Space direction="vertical" style={{ width: '100%' }}>
              <Input
                placeholder="房间ID"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
              />
              <Button type="primary" block onClick={handleJoinRoom}>
                加入/创建房间
              </Button>
            </Space>
          ) : (
            <Space direction="vertical" style={{ width: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Statistic 
                  title="我的筹码" 
                  value={myPlayer?.chips || 0} 
                  prefix="💰"
                />
                <Button 
                  danger 
                  size="small"
                  onClick={handleLeaveRoom}
                >
                  退出房间
                </Button>
              </div>
              
              {gameState?.phase === 'betting' && (
                <div>
                  <Space.Compact style={{ width: '100%', marginBottom: 8 }}>
                    <Input
                      type="number"
                      value={betAmount}
                      onChange={(e) => setBetAmount(Number(e.target.value))}
                      min={gameState.minBet}
                      max={gameState.maxBet}
                      placeholder={`${gameState.minBet}-${gameState.maxBet}`}
                    />
                    <Button 
                      type="primary" 
                      onClick={handleBet}
                      disabled={!betAmount || betAmount < gameState.minBet || betAmount > gameState.maxBet || betAmount > (myPlayer?.chips || 0)}
                    >
                      下注 {betAmount > 0 ? `(${betAmount})` : ''}
                    </Button>
                  </Space.Compact>
                  {myPlayer && myPlayer.hands.length > 0 && myPlayer.hands[0].bet > 0 && (
                    <div style={{ textAlign: 'center', color: '#52c41a', fontSize: '12px' }}>
                      ✅ 已下注 {myPlayer.hands[0].bet} 筹码，等待其他玩家...
                    </div>
                  )}
                </div>
              )}
              
              {gameState?.phase === 'playing' && isMyTurn && (
                <div>
                  <Space style={{ width: '100%', marginBottom: 8 }}>
                    <Button type="primary" onClick={handleHit} block size="large">
                      🎴 要牌 (Hit)
                    </Button>
                    <Button onClick={handleStand} block size="large">
                      ✋ 停牌 (Stand)
                    </Button>
                  </Space>
                  <div style={{ textAlign: 'center', color: '#faad14', fontSize: '12px' }}>
                    ⚡ 请在倒计时结束前选择操作
                  </div>
                </div>
              )}
              
              {gameState?.phase === 'playing' && !isMyTurn && (
                <div style={{ textAlign: 'center', color: '#722ed1', fontSize: '12px' }}>
                  ⏳ 等待其他玩家行动...
                </div>
              )}
              
              {gameState && (
                <GamePhaseIndicator gameState={gameState} isMyTurn={isMyTurn} myUserId={myUserId} />
              )}
            </Space>
          )}
        </ControlPanel>
      </Badge.Ribbon>

      {gameState && (
        <GameTable>
          <DealerArea>
            <h2 style={{ color: 'white', marginBottom: 20 }}>
              👤 庄家 {gameState.dealer.cards.length > 0 && `(${gameState.dealer.score})`}
            </h2>
            <CardsDisplay>
              {gameState.dealer.cards.map((card, index) => renderCard(card, index))}
            </CardsDisplay>
          </DealerArea>

          <PlayersArea>
            {gameState.players.map((player, index) => {
              const isCurrentPlayer = index === gameState.currentPlayerIndex
              const isMe = player.userId === myUserId
              
              return (
                <PlayerBox 
                  key={player.userId}
                  $isActive={isCurrentPlayer}
                >
                  <div style={{ 
                    color: 'white', 
                    fontWeight: 'bold',
                    marginBottom: 10,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}>
                    <span>
                      {isMe && '⭐ '}
                      {isCurrentPlayer && gameState.phase === 'playing' && '👉 '}
                      {player.nickname}
                      {isCurrentPlayer && gameState.phase === 'playing' && (
                        <span style={{ 
                          marginLeft: '8px', 
                          fontSize: '12px', 
                          background: '#f5222d',
                          padding: '2px 6px',
                          borderRadius: '8px'
                        }}>
                          轮到你了！
                        </span>
                      )}
                    </span>
                    <span>💰 {player.chips}</span>
                  </div>
                  
                  {player.hands.map((hand, handIndex) => (
                    <div key={handIndex} style={{ marginBottom: 15 }}>
                      <CardsDisplay>
                        {hand.cards.map((card, cardIndex) => renderCard(card, cardIndex))}
                      </CardsDisplay>
                      <div style={{ color: 'white', textAlign: 'center' }}>
                        <div>点数: {hand.score}</div>
                        <div>下注: {hand.bet}</div>
                        {hand.status && <Badge status="success" text={hand.status} />}
                      </div>
                    </div>
                  ))}
                </PlayerBox>
              )
            })}
          </PlayersArea>
        </GameTable>
      )}
    </Container>
  )
}

export default App
