/**
 * 运行所有测试
 */

import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

interface TestResult {
  name: string;
  passed: boolean;
  duration: number;
}

async function runTest(name: string, file: string): Promise<TestResult> {
  const startTime = Date.now();
  
  return new Promise((resolve) => {
    console.log(`\n${colors.cyan}▶ Running: ${name}${colors.reset}`);
    console.log('─'.repeat(50));
    
    const child = spawn('npx', ['tsx', file], {
      cwd: __dirname,
      stdio: 'inherit',
      shell: true,
    });
    
    child.on('close', (code) => {
      const duration = Date.now() - startTime;
      const passed = code === 0;
      
      console.log('─'.repeat(50));
      if (passed) {
        console.log(`${colors.green}✓ ${name} passed${colors.reset} (${duration}ms)`);
      } else {
        console.log(`${colors.red}✗ ${name} failed${colors.reset} (${duration}ms)`);
      }
      
      resolve({ name, passed, duration });
    });
    
    child.on('error', (error) => {
      const duration = Date.now() - startTime;
      console.log(`${colors.red}✗ ${name} error: ${error.message}${colors.reset}`);
      resolve({ name, passed: false, duration });
    });
  });
}

async function main() {
  console.log(`
${colors.cyan}╔═══════════════════════════════════════════════════════════════╗
║              Gateway-Worker Framework Test Suite               ║
╚═══════════════════════════════════════════════════════════════╝${colors.reset}
`);

  const tests = [
    { name: 'Single Client Test', file: 'test-single.ts' },
    { name: 'Multi-Client Test', file: 'test-multi.ts' },
    { name: 'Multi-Room Test', file: 'test-multi-room.ts' },
    { name: 'State Sync Test', file: 'test-state-sync.ts' },
    { name: 'Reconnect Test', file: 'test-reconnect.ts' },
    { name: 'Persistence Test', file: 'test-persistence.ts' },
  ];

  const results: TestResult[] = [];

  for (const test of tests) {
    const result = await runTest(test.name, test.file);
    results.push(result);
    
    // 短暂等待，让资源释放
    await new Promise(r => setTimeout(r, 500));
  }

  // 总结
  console.log(`
${colors.yellow}
╔═══════════════════════════════════════════════════════════════╗
║                        TEST SUMMARY                            ║
╚═══════════════════════════════════════════════════════════════╝${colors.reset}
`);

  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;
  const totalDuration = results.reduce((sum, r) => sum + r.duration, 0);

  for (const result of results) {
    const icon = result.passed ? `${colors.green}✓${colors.reset}` : `${colors.red}✗${colors.reset}`;
    console.log(`  ${icon} ${result.name.padEnd(25)} ${(result.duration + 'ms').padStart(8)}`);
  }

  console.log('\n' + '─'.repeat(50));
  console.log(`  ${colors.green}Passed:${colors.reset} ${passed}`);
  console.log(`  ${colors.red}Failed:${colors.reset} ${failed}`);
  console.log(`  Total:  ${results.length}`);
  console.log(`  Time:   ${totalDuration}ms`);
  console.log('─'.repeat(50));

  if (failed === 0) {
    console.log(`\n${colors.green}✓ All tests passed!${colors.reset}\n`);
    process.exit(0);
  } else {
    console.log(`\n${colors.red}✗ ${failed} test(s) failed!${colors.reset}\n`);
    process.exit(1);
  }
}

main().catch(error => {
  console.error('Test runner error:', error);
  process.exit(1);
});
