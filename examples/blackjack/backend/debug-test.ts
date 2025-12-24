/**
 * 调试版本的测试客户端
 * 添加详细日志以排查问题
 */

import { Client, Room } from '@gw/client';
import { BlackjackMessageId, type BlackjackGameState } from './src/types';

const WS_URL = process.env.WS_URL || 'ws://localhost:27100/ws';
const TOKEN = process.env.TOKEN || 'player_test123';

async function debugTest() {
  console.log('🔍 Debug Test - Detailed Logging\n');
  console.log('📌 Environment:');
  console.log('   WS_URL:', WS_URL);
  console.log('   TOKEN:', TOKEN);
  console.log('');

  const client = new Client(WS_URL, {
    autoReconnect: false,
    requestTimeout: 5000,
  });

  client.onStateChange((state) => {
    console.log(`📡 Connection state: ${state}`);
  });

  try {
    console.log('🔌 Connecting...');
    
    // 手动连接
    await client.connect();
    console.log('✅ Connected!\n');
    
    // 等待一下确保连接稳定
    await new Promise(resolve => setTimeout(resolve, 500));
    
    console.log('🔐 Authenticating with token:', TOKEN);
    console.log('   Sending AUTH_REQ...\n');
    
    // 认证
    try {
      await client.auth(TOKEN);
      console.log('✅ Authentication successful!');
      console.log('   User ID:', client.userId);
    } catch (error) {
      console.error('❌ Authentication failed:', error);
      throw error;
    }

    // 断开
    console.log('\n👋 Disconnecting...');
    client.disconnect();
    console.log('✅ Test completed successfully!');

  } catch (error) {
    console.error('\n❌ Test failed:', error);
    client.disconnect();
    process.exit(1);
  }
}

debugTest();
