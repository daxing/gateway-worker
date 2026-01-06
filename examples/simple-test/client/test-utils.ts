/**
 * 测试工具类
 * 提供统一的测试辅助函数
 */

import { Client } from '@roomkit/client';

// 测试消息类型（与后端一致）- 使用字符串格式
export const TestMessageType = {
  PING: 'test:ping',
  COUNTER_INC: 'test:counter:inc',
  COUNTER_DEC: 'test:counter:dec',
  SET_NAME: 'test:name:set',
  BROADCAST_MSG: 'test:broadcast',
  PONG: 'test:pong',
  COUNTER_CHANGED: 'test:counter:changed',
  NAME_CHANGED: 'test:name:changed',
  USER_MESSAGE: 'test:user:message',
} as const;

// 兼容旧代码的别名
export const TestMessageId = TestMessageType;

// 房间状态类型定义
export interface TestRoomState {
  counter: number;
  roomName: string;
  players: Array<{ userId: string; name: string }>;
  lastUpdated: number;
  messages: any[];
}

// Gateway 地址（默认端口 18080）
export const GATEWAY_URL = process.env.GATEWAY_URL || 'ws://localhost:27100';

// 颜色输出
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
};

/**
 * 日志工具
 */
export const log = {
  info: (msg: string, ...args: any[]) => {
    console.log(`${colors.blue}ℹ${colors.reset} ${msg}`, ...args);
  },
  success: (msg: string, ...args: any[]) => {
    console.log(`${colors.green}✓${colors.reset} ${msg}`, ...args);
  },
  error: (msg: string, ...args: any[]) => {
    console.log(`${colors.red}✗${colors.reset} ${msg}`, ...args);
  },
  warn: (msg: string, ...args: any[]) => {
    console.log(`${colors.yellow}⚠${colors.reset} ${msg}`, ...args);
  },
  step: (step: number, total: number, msg: string) => {
    console.log(`${colors.cyan}[${step}/${total}]${colors.reset} ${msg}`);
  },
  section: (title: string) => {
    console.log(`\n${colors.yellow}━━━ ${title} ━━━${colors.reset}\n`);
  },
  data: (label: string, data: any) => {
    console.log(`${colors.gray}    ${label}:${colors.reset}`, 
      typeof data === 'object' ? JSON.stringify(data, null, 2) : data);
  },
};

/**
 * 等待指定毫秒
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 创建测试客户端
 */
export async function createTestClient(userId: string): Promise<Client> {
  const client = new Client(GATEWAY_URL, {
    requestTimeout: 5000,
  });
  
  await client.auth(`player_${userId}`);
  return client;
}

/**
 * 测试结果统计
 */
export class TestResult {
  private passed = 0;
  private failed = 0;
  private results: Array<{ name: string; passed: boolean; error?: string }> = [];

  assert(name: string, condition: boolean, error?: string): boolean {
    if (condition) {
      this.passed++;
      this.results.push({ name, passed: true });
      log.success(name);
    } else {
      this.failed++;
      this.results.push({ name, passed: false, error });
      log.error(`${name}${error ? `: ${error}` : ''}`);
    }
    return condition;
  }

  assertEq<T>(name: string, actual: T, expected: T): boolean {
    const passed = actual === expected;
    if (!passed) {
      return this.assert(name, false, `expected ${expected}, got ${actual}`);
    }
    return this.assert(name, true);
  }

  summary(): { passed: number; failed: number; total: number } {
    const total = this.passed + this.failed;
    console.log('\n' + '─'.repeat(50));
    console.log(`${colors.cyan}Test Results:${colors.reset}`);
    console.log(`  ${colors.green}Passed: ${this.passed}${colors.reset}`);
    console.log(`  ${colors.red}Failed: ${this.failed}${colors.reset}`);
    console.log(`  Total:  ${total}`);
    console.log('─'.repeat(50));
    
    if (this.failed === 0) {
      console.log(`${colors.green}✓ All tests passed!${colors.reset}\n`);
    } else {
      console.log(`${colors.red}✗ Some tests failed!${colors.reset}\n`);
    }
    
    return { passed: this.passed, failed: this.failed, total };
  }
}

/**
 * 带超时的 Promise
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg?: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(errorMsg || `Timeout after ${ms}ms`));
    }, ms);
    
    promise
      .then(result => {
        clearTimeout(timer);
        resolve(result);
      })
      .catch(err => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * 等待消息
 */
export function waitForMessage<T>(
  room: any,
  msgType: string,
  timeout = 5000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for message ${msgType}`));
    }, timeout);
    
    const cleanup = room.onMessage(msgType, (payload: T) => {
      clearTimeout(timer);
      cleanup();
      resolve(payload);
    });
  });
}
