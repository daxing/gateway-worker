import React, { useState, useEffect, useCallback, useRef } from 'react'
import { Card as AntCard, Button, Input, Space, message, Badge, Statistic } from 'antd'
import styled from 'styled-components'
import { Client, Room, MessageId } from '@gw/client'

// VSCode 端口转发友好的配置
const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:27100/ws'

const BlackjackMessageId = {
  BET: 3101,
  BET_RES: 3102,
  HIT: 3103,
  STAND: 3104,
  DOUBLE: 3105,
  RESULT: 3113,
  STATE: 3114,
  GET_STATE: 3115,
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
  roomId?: string  // 房间ID，用于消息路由
  phase: string
  players: Player[]
  dealer: {
    cards: Card[]
    score: number
  }
  currentPlayerIndex: number
  minBet: number
  maxBet: number
  phaseTimeLeft?: number
  phaseStartTime?: number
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

interface CountdownTimerProps {
  timeLeft: number
  total: number
}

const CountdownTimer: React.FC<CountdownTimerProps> = ({ timeLeft, total }) => {
  const percentage = (timeLeft / total) * 100
  const color = percentage > 50 ? '#52c41a' : percentage > 25 ? '#faad14' : '#f5222d'
  
  return (
    <div style={{ marginTop: '8px' }}>
      <div style={{ 
        background: 'rgba(255,255,255,0.2)', 
        borderRadius: '10px', 
        height: '6px',
        overflow: 'hidden'
      }}>
        <div style={{
          background: color,
          height: '100%',
          width: `${percentage}%`,
          transition: 'width 0.3s ease'
        }} />
      </div>
      <div style={{ marginTop: '4px', fontSize: '12px' }}>
        剩余时间: {timeLeft}秒
      </div>
    </div>
  )
}

const GamePhaseIndicator: React.FC<GamePhaseIndicatorProps> = ({ 
  gameState, 
  isMyTurn, 
  myUserId 
}) => {
  const [currentTime, setCurrentTime] = useState(Date.now())
  
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now())
    }, 100)
    return () => clearInterval(timer)
  }, [])

  const getPhaseDescription = () => {
    const { phase, players, currentPlayerIndex } = gameState
    
    switch (phase) {
      case 'betting':
        return '请所有玩家下注'
      case 'dealing':
        return '正在发牌...'
      case 'playing':
        if (isMyTurn) {
          return '轮到你了！请选择行动'
        }
        const currentPlayer = players[currentPlayerIndex]
        return `等待 ${currentPlayer?.nickname || '玩家'} 行动中...`
      case 'dealer_turn':
        return '庄家行动中...'
      case 'showdown':
        return '结算中...'
      case 'end':
        return '游戏结束'
      default:
        return '等待中...'
    }
  }

  const getPhaseTitle = () => {
    const { phase } = gameState
    switch (phase) {
      case 'betting': return '💰 下注阶段'
      case 'dealing': return '🎴 发牌阶段'
      case 'playing': return '🎮 游戏阶段'
      case 'dealer_turn': return '🤵 庄家回合'
      case 'showdown': return '🎯 结算阶段'
      case 'end': return '🏁 游戏结束'
      default: return '⏳ 等待中'
    }
  }

  const calculateTimeLeft = () => {
    if (!gameState.phaseStartTime || !gameState.phaseTimeLeft) {
      return null
    }
    
    const elapsed = Math.floor((currentTime - gameState.phaseStartTime) / 1000)
    const remaining = Math.max(0, gameState.phaseTimeLeft - elapsed)
    return { remaining, total: gameState.phaseTimeLeft }
  }

  const timeInfo = calculateTimeLeft()

  return (
    <PhaseIndicatorContainer>
      <PhaseTitle>{getPhaseTitle()}</PhaseTitle>
      <PhaseDescription>{getPhaseDescription()}</PhaseDescription>
      {timeInfo && timeInfo.remaining > 0 && (
        <CountdownTimer timeLeft={timeInfo.remaining} total={timeInfo.total} />
      )}
    </PhaseIndicatorContainer>
  )
}

// Styled components
const AppContainer = styled.div`
  min-height: 100vh;
  background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
`

const Header = styled.div`
  width: 100%;
  max-width: 1200px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding: 15px 20px;
  background: rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(10px);
  border-radius: 10px;
  color: white;
`

const Title = styled.h1`
  margin: 0;
  color: white;
  font-size: 28px;
`

const GameTable = styled.div`
  width: 100%;
  max-width: 1200px;
  background: #1a5928;
  border-radius: 20px;
  padding: 30px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
  border: 5px solid #8b4513;
`

const DealerSection = styled.div`
  text-align: center;
  margin-bottom: 40px;
  padding: 20px;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 10px;
`

const PlayersSection = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 20px;
  margin-top: 30px;
`

const PlayerCard = styled(AntCard)<{ $isActive?: boolean; $isMe?: boolean }>`
  border: 3px solid ${props => props.$isActive ? '#ffd700' : props.$isMe ? '#52c41a' : '#666'};
  background: ${props => props.$isMe ? 'rgba(82, 196, 26, 0.1)' : 'rgba(255, 255, 255, 0.05)'};
  box-shadow: ${props => props.$isActive ? '0 0 20px rgba(255, 215, 0, 0.5)' : 'none'};
  transition: all 0.3s ease;
  
  .ant-card-head {
    background: ${props => props.$isActive ? 'rgba(255, 215, 0, 0.2)' : 'transparent'};
    border-bottom: 2px solid ${props => props.$isActive ? '#ffd700' : '#444'};
  }
`

const CardsDisplay = styled.div`
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
  margin: 15px 0;
`

const PlayingCard = styled.div<{ $suit: string; $hidden?: boolean }>`
  width: 60px;
  height: 84px;
  background: ${props => props.$hidden ? '#2c3e50' : 'white'};
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-weight: bold;
  font-size: 18px;
  color: ${props => {
    if (props.$hidden) return '#7f8c8d';
    return ['♥', '♦'].includes(props.$suit) ? '#e74c3c' : '#2c3e50';
  }};
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.2);
  border: 2px solid ${props => props.$hidden ? '#34495e' : '#ecf0f1'};
`

const ActionButtons = styled.div`
  display: flex;
  gap: 10px;
  justify-content: center;
  margin-top: 20px;
  flex-wrap: wrap;
`

const BetInput = styled(Input)`
  width: 120px;
`

const StatusBadge = styled(Badge)`
  margin-left: 10px;
`

function App() {
  const [nickname, setNickname] = useState('')
  const [roomId, setRoomId] = useState('')
  const [connected, setConnected] = useState(false)
  const [userId, setUserId] = useState<string>('')
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [betAmount, setBetAmount] = useState<number>(100)
  
  const clientRef = useRef<Client | null>(null)
  const roomRef = useRef<Room<GameState> | null>(null)

  // 初始化连接
  useEffect(() => {
    const initClient = async () => {
      try {
        const client = new Client(WS_URL, {
          autoReconnect: true,
          reconnectDelay: 1000,
          heartbeatInterval: 20000,
        })
        
        clientRef.current = client
        
        client.onStateChange((state) => {
          console.log('[Client] State changed:', state)
          if (state === 'disconnected') {
            setConnected(false)
            setGameState(null)
          }
        })
        
      } catch (error) {
        console.error('[Client] Init error:', error)
        message.error('初始化客户端失败')
      }
    }
    
    initClient()
    
    return () => {
      roomRef.current?.leave()
      clientRef.current?.disconnect()
    }
  }, [])

  // 连接并加入游戏
  const handleConnect = async () => {
    if (!nickname.trim()) {
      message.warning('请输入昵称')
      return
    }

    try {
      const client = clientRef.current
      if (!client) {
        throw new Error('Client not initialized')
      }

      // 认证 - 后端需要 player_ 前缀
      await client.auth(`player_${nickname}`)
      
      // **先设置消息监听器，再加入房间**
      // 这样可以确保不会错过后端onJoin时立即发送的STATE消息
      
      // 创建一个临时的消息处理函数，等加入房间后再设置到room上
      const stateHandler = (state: GameState) => {
        console.log('[Room] ✅ STATE received:', {
          phase: state.phase,
          playerCount: state.players?.length,
          hasDealer: !!state.dealer,
          roomId: state.roomId
        })
        setGameState(state)
      }
      
      // 加入或创建房间
      // 如果提供了roomId，则尝试加入该房间；否则自动匹配或创建
      const room = await client.joinOrCreate<GameState>('blackjack', {
        nickname,
        roomId: roomId.trim() || undefined, // 只有明确输入时才指定roomId
        minBet: 10,
        maxBet: 1000,
      })
      
      roomRef.current = room
      setUserId(client.userId || '')
      setConnected(true)
      message.success('成功加入游戏！')

      // 监听游戏状态更新（自定义STATE消息）
      room.onMessage(BlackjackMessageId.STATE, stateHandler)

      // 监听状态变化（SDK内置）
      room.onStateChange(stateHandler)

      // 主动请求一次游戏状态，确保立即获取当前状态
      console.log('[Room] 🔄 Requesting initial game state...')
      await room.send(BlackjackMessageId.GET_STATE, {})

      // 监听玩家加入
      room.onMessage(MessageId.PLAYER_JOINED, (payload: any) => {
        message.info(`${payload.nickname} 加入了游戏`)
      })

      // 监听玩家离开
      room.onMessage(MessageId.PLAYER_LEFT, (payload: any) => {
        message.info(`${payload.nickname} 离开了游戏`)
      })

      // 监听系统消息
      room.onMessage(MessageId.SYSTEM_MESSAGE, (payload: any) => {
        message.info(payload.message || payload.msg || '系统消息')
      })

      // 监听下注响应
      room.onMessage(BlackjackMessageId.BET_RES, (payload: any) => {
        if (payload.success) {
          message.success('下注成功！')
        } else {
          message.error(payload.error || '下注失败')
        }
      })

      // 监听游戏结果
      room.onMessage(BlackjackMessageId.RESULT, (payload: any) => {
        const { result, payout } = payload
        if (result === 'win') {
          message.success(`🎉 你赢了！获得 ${payout} 筹码`)
        } else if (result === 'lose') {
          message.error(`😢 你输了！损失 ${payout} 筹码`)
        } else if (result === 'push') {
          message.info(`🤝 平局！返还 ${payout} 筹码`)
        } else if (result === 'blackjack') {
          message.success(`🎰 Blackjack! 获得 ${payout} 筹码`)
        }
      })

      // 监听错误
      room.onError((error) => {
        console.error('[Room] Error:', error)
        message.error(error.message || '发生错误')
      })

      // 监听离开
      room.onLeave((code) => {
        console.log('[Room] Left room:', code)
        setConnected(false)
        setGameState(null)
        message.info('已离开游戏')
      })

    } catch (error: any) {
      console.error('[Connect] Error:', error)
      message.error(error.message || '连接失败')
    }
  }

  // 离开房间
  const handleLeaveRoom = async () => {
    try {
      await roomRef.current?.leave()
      setConnected(false)
      setGameState(null)
      message.success('已退出游戏')
    } catch (error: any) {
      console.error('[Leave] Error:', error)
      message.error(error.message || '退出失败')
    }
  }

  // 下注
  const handleBet = () => {
    if (!betAmount || betAmount <= 0) {
      message.warning('请输入有效的下注金额')
      return
    }
    
    roomRef.current?.send(BlackjackMessageId.BET, { amount: betAmount })
  }

  // 要牌
  const handleHit = () => {
    roomRef.current?.send(BlackjackMessageId.HIT, {})
  }

  // 停牌
  const handleStand = () => {
    roomRef.current?.send(BlackjackMessageId.STAND, {})
  }

  // 加倍
  const handleDouble = () => {
    roomRef.current?.send(BlackjackMessageId.DOUBLE, {})
  }

  // 获取我的玩家信息
  const getMyPlayer = () => {
    return gameState?.players.find(p => p.userId === userId)
  }

  // 判断是否轮到我
  const isMyTurn = () => {
    if (!gameState || gameState.phase !== 'playing') return false
    const currentPlayer = gameState.players[gameState.currentPlayerIndex]
    return currentPlayer?.userId === userId
  }

  // 渲染卡牌
  const renderCard = (card: Card) => (
    <PlayingCard key={`${card.suit}-${card.rank}`} $suit={card.suit} $hidden={card.hidden}>
      {card.hidden ? '?' : (
        <>
          <div>{card.rank}</div>
          <div>{card.suit}</div>
        </>
      )}
    </PlayingCard>
  )

  // 未连接界面
  if (!connected) {
    return (
      <AppContainer>
        <div style={{ 
          background: 'white', 
          padding: '40px', 
          borderRadius: '10px',
          boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
          textAlign: 'center',
          maxWidth: '400px'
        }}>
          <Title style={{ color: '#1890ff', marginBottom: '30px' }}>🎰 Blackjack</Title>
          <Space direction="vertical" size="large" style={{ width: '100%' }}>
            <Input
              size="large"
              placeholder="输入你的昵称"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onPressEnter={handleConnect}
            />
            <Input
              size="large"
              placeholder="房间号（留空自动创建新房间）"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              onPressEnter={handleConnect}
            />
            <Button 
              type="primary" 
              size="large" 
              block
              onClick={handleConnect}
            >
              进入游戏
            </Button>
          </Space>
        </div>
      </AppContainer>
    )
  }

  // 游戏界面
  const myPlayer = getMyPlayer()
  const canBet = gameState?.phase === 'betting'
  const canPlay = isMyTurn()

  console.log('[App] Current gameState:', gameState)
  console.log('[App] Players:', gameState?.players)

  // 直接显示游戏界面，不再有加载状态
  // 如果gameState为null，显示一个友好的等待提示
  const renderWaitingMessage = () => {
    if (!gameState) {
      return (
        <div style={{
          textAlign: 'center',
          color: 'white',
          padding: '40px',
          fontSize: '18px'
        }}>
          <div style={{ marginBottom: '10px' }}>🎰</div>
          <div>正在同步游戏状态...</div>
          <div style={{ fontSize: '14px', color: '#ccc', marginTop: '10px' }}>
            房间已连接，即将开始
          </div>
        </div>
      )
    }
    
    // 根据不同阶段显示提示
    switch (gameState.phase) {
      case 'waiting':
        return (
          <div style={{
            textAlign: 'center',
            color: 'white',
            padding: '40px',
            fontSize: '18px'
          }}>
            <div style={{ marginBottom: '10px' }}>⏳</div>
            <div>等待更多玩家加入...</div>
            <div style={{ fontSize: '14px', color: '#ccc', marginTop: '10px' }}>
              当前 {gameState.players.length} 人在线
            </div>
          </div>
        )
      case 'betting':
        return null // 显示正常的下注界面
      case 'playing':
      case 'dealer-turn':
        if (!isMyTurn()) {
          return (
            <div style={{
              textAlign: 'center',
              color: 'white',
              padding: '20px',
              fontSize: '16px',
              background: 'rgba(0,0,0,0.3)',
              borderRadius: '10px',
              margin: '20px 0'
            }}>
              <div style={{ marginBottom: '10px' }}>👀</div>
              <div>游戏进行中，请等待本轮结束</div>
              <div style={{ fontSize: '14px', color: '#ccc', marginTop: '10px' }}>
                下一轮即可参与
              </div>
            </div>
          )
        }
        return null
      default:
        return null
    }
  }

  return (
    <AppContainer>
      <Header>
        <Title>🎰 Blackjack</Title>
        <Space>
          {myPlayer && (
            <>
              <Statistic 
                title="筹码" 
                value={myPlayer.chips} 
                valueStyle={{ color: '#ffd700', fontSize: '20px' }}
              />
              <div style={{ color: 'white' }}>
                {myPlayer.nickname}
              </div>
            </>
          )}
          <Button danger onClick={handleLeaveRoom}>退出游戏</Button>
        </Space>
      </Header>

      <GameTable>
        {gameState && (
          <GamePhaseIndicator 
            gameState={gameState} 
            isMyTurn={canPlay}
            myUserId={userId}
          />
        )}

        {/* 等待消息 - 在没有游戏状态或等待阶段显示 */}
        {renderWaitingMessage()}

        {/* 庄家 */}
        {gameState?.dealer && (
          <DealerSection>
            <h2 style={{ color: 'white', marginBottom: '15px' }}>
              🤵 庄家 
              {gameState.dealer.score > 0 && (
                <span style={{ marginLeft: '10px' }}>
                  (点数: {gameState.dealer.score})
                </span>
              )}
            </h2>
            <CardsDisplay>
              {gameState.dealer.cards.map((card, idx) => renderCard(card))}
            </CardsDisplay>
          </DealerSection>
        )}

        {/* 玩家区域 */}
        {gameState?.players && gameState.players.length > 0 && (
          <PlayersSection>
            {gameState.players.map((player) => {
              const isMe = player.userId === userId
              const isActive = gameState.phase === 'playing' && 
                             gameState.players[gameState.currentPlayerIndex]?.userId === player.userId

              return (
                <PlayerCard
                  key={player.userId}
                  $isActive={isActive}
                  $isMe={isMe}
                  title={
                    <Space>
                      <span>{player.nickname}</span>
                      {isMe && <StatusBadge status="success" text="你" />}
                      {isActive && <StatusBadge status="processing" text="进行中" />}
                    </Space>
                  }
                  extra={`💰 ${player.chips}`}
                >
                  {player.hands.map((hand, handIdx) => (
                    <div key={handIdx} style={{ marginBottom: '15px' }}>
                      <div style={{ color: 'white', marginBottom: '8px', textAlign: 'center' }}>
                        点数: {hand.score} | 下注: {hand.bet}
                        {hand.status && (
                          <span style={{ 
                            marginLeft: '8px', 
                            color: hand.status === 'bust' ? '#f5222d' : 
                                   hand.status === 'blackjack' ? '#ffd700' : '#52c41a'
                          }}>
                            ({hand.status})
                          </span>
                        )}
                      </div>
                      <CardsDisplay>
                        {hand.cards.map((card, cardIdx) => renderCard(card))}
                      </CardsDisplay>
                    </div>
                  ))}

                  {/* 行动按钮 */}
                  {isMe && (
                    <ActionButtons>
                      {canBet && (
                        <>
                          <BetInput
                            type="number"
                            value={betAmount}
                            onChange={(e) => setBetAmount(Number(e.target.value))}
                            min={gameState.minBet}
                            max={gameState.maxBet}
                            placeholder="下注金额"
                          />
                          <Button type="primary" onClick={handleBet}>
                            下注
                          </Button>
                        </>
                      )}
                      
                      {canPlay && (
                        <>
                          <Button type="primary" onClick={handleHit}>
                            要牌 (Hit)
                          </Button>
                          <Button onClick={handleStand}>
                            停牌 (Stand)
                          </Button>
                          {player.hands[0].cards.length === 2 && (
                            <Button onClick={handleDouble}>
                              加倍 (Double)
                            </Button>
                          )}
                        </>
                      )}
                    </ActionButtons>
                  )}
                </PlayerCard>
              )
            })}
          </PlayersSection>
        )}
      </GameTable>
    </AppContainer>
  )
}

export default App
