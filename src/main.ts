// ============================================================================
// 主入口
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { MessageRouter } from './router.js';
import { WeChatAdapter } from './adapters/wechat.js';
import { FeishuAdapter } from './adapters/feishu.js';
import { CodexAgent } from './agents/codex.js';
import { startQrLogin, waitForQrScan } from './adapters/wechat-login.js';

/**
 * 支持的权限模式
 */
type PermissionMode = 'default' | 'acceptEdits' | 'plan' | 'auto';

const DEFAULT_WECHAT_BASE_URL = 'https://ilinkai.weixin.qq.com';
const ENV_PATH = path.resolve(process.cwd(), '.env');
const QR_PATH = path.resolve(process.cwd(), '.wechat-qrcode.png');

function parseEnvFile(content: string): Record<string, string> {
  const env: Record<string, string> = {};

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) continue;

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    env[key] = value;
  }

  return env;
}

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;

  const env = parseEnvFile(fs.readFileSync(filePath, 'utf-8'));
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function writeEnvFile(filePath: string, env: Record<string, string>): void {
  const lines = [
    '# IM Agent Bridge local configuration',
    ...Object.entries(env).map(([key, value]) => `${key}=${value}`),
    '',
  ];
  fs.writeFileSync(filePath, lines.join('\n'));
}

function openFile(filePath: string): void {
  const platform = process.platform;

  if (platform === 'darwin') {
    spawnSync('open', [filePath], { stdio: 'ignore' });
    return;
  }

  if (platform === 'win32') {
    spawnSync('cmd', ['/c', 'start', '', filePath], { stdio: 'ignore' });
    return;
  }

  spawnSync('xdg-open', [filePath], { stdio: 'ignore' });
}

function parsePermissionMode(value?: string): PermissionMode {
  if (
    value === 'default' ||
    value === 'acceptEdits' ||
    value === 'plan' ||
    value === 'auto'
  ) {
    return value;
  }
  return 'default';
}

async function setupWeChat(): Promise<void> {
  loadEnvFile(ENV_PATH);

  const currentEnv = {
    WECHAT_TOKEN: process.env.WECHAT_TOKEN || '',
    WECHAT_ACCOUNT_ID: process.env.WECHAT_ACCOUNT_ID || '',
    WECHAT_BASE_URL: process.env.WECHAT_BASE_URL || DEFAULT_WECHAT_BASE_URL,
    WORKING_DIR: process.env.WORKING_DIR || process.cwd(),
    PERMISSION_MODE: parsePermissionMode(process.env.PERMISSION_MODE),
  };

  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log('微信配置向导\n');

    const modeInput = await rl.question(
      '配置方式 (scan/manual) [scan]: ',
    );
    const mode = (modeInput.trim() || 'scan').toLowerCase();

    let token = currentEnv.WECHAT_TOKEN;
    let accountId = currentEnv.WECHAT_ACCOUNT_ID;
    let baseUrl = currentEnv.WECHAT_BASE_URL;

    if (mode === 'scan') {
      while (true) {
        const qr = await startQrLogin(baseUrl);
        const isHeadlessLinux = process.platform === 'linux' &&
          !process.env.DISPLAY &&
          !process.env.WAYLAND_DISPLAY;

        if (isHeadlessLinux) {
          const qrcodeTerminal = await import('qrcode-terminal');
          console.log('\n请用微信扫描下方二维码：\n');
          qrcodeTerminal.default.generate(qr.qrcodeUrl, { small: true });
          console.log();
        } else {
          const QRCode = await import('qrcode');
          const pngData = await QRCode.toBuffer(qr.qrcodeUrl, { type: 'png', width: 400, margin: 2 });
          fs.writeFileSync(QR_PATH, pngData);
          openFile(QR_PATH);
          console.log(`已打开二维码图片: ${QR_PATH}`);
        }

        console.log('等待扫码绑定...');

        try {
          const auth = await waitForQrScan(qr.qrcodeId, qr.baseUrl);
          token = auth.token;
          accountId = auth.accountId;
          baseUrl = auth.baseUrl;
          console.log('✅ 微信扫码绑定成功');
          break;
        } catch (error: any) {
          if (String(error?.message || '').includes('二维码已过期')) {
            console.log('⚠️ 二维码已过期，正在刷新...\n');
            continue;
          }
          throw error;
        }
      }

      try {
        fs.unlinkSync(QR_PATH);
      } catch {}
    } else {
      console.log('使用手动 token 配置。\n');

      const tokenInput = await rl.question(
        `WECHAT_TOKEN [${currentEnv.WECHAT_TOKEN ? '已存在，回车保留' : '必填'}]: `,
      );
      token = tokenInput.trim() || currentEnv.WECHAT_TOKEN;

      const accountIdInput = await rl.question(
        `WECHAT_ACCOUNT_ID [${currentEnv.WECHAT_ACCOUNT_ID || '必填'}]: `,
      );
      accountId = accountIdInput.trim() || currentEnv.WECHAT_ACCOUNT_ID;

      if (!token) {
        throw new Error('WECHAT_TOKEN 不能为空');
      }
      if (!accountId) {
        throw new Error('WECHAT_ACCOUNT_ID 不能为空');
      }
    }

    const baseUrlInput = await rl.question(
      `WECHAT_BASE_URL [${baseUrl}]: `,
    );
    const workingDirInput = await rl.question(
      `WORKING_DIR [${currentEnv.WORKING_DIR}]: `,
    );
    const permissionModeInput = await rl.question(
      `PERMISSION_MODE (default/acceptEdits/plan/auto) [${currentEnv.PERMISSION_MODE}]: `,
    );

    writeEnvFile(ENV_PATH, {
      WECHAT_TOKEN: token,
      WECHAT_ACCOUNT_ID: accountId,
      WECHAT_BASE_URL: baseUrlInput.trim() || baseUrl,
      WORKING_DIR: workingDirInput.trim() || currentEnv.WORKING_DIR,
      PERMISSION_MODE: parsePermissionMode(permissionModeInput.trim() || currentEnv.PERMISSION_MODE),
    });

    console.log(`\n✅ 已写入 ${ENV_PATH}`);
    console.log('下一步: 运行 `npm run build && npm start`');
  } finally {
    rl.close();
  }
}

/**
 * 示例：同时接入微信和飞书
 */
async function startBridge() {
  loadEnvFile(ENV_PATH);

  console.log('🚀 IM Agent Bridge 启动中...\n');

  // 1. 创建 Agent
  const agent = new CodexAgent();

  // 2. 创建路由器
  const router = new MessageRouter(agent, {
    workingDirectory: process.env.WORKING_DIR || process.cwd(),
    permissionMode: parsePermissionMode(process.env.PERMISSION_MODE),
    model: process.env.MODEL,
  });

  // 3. 注册微信适配器
  if (process.env.WECHAT_TOKEN) {
    const wechatAdapter = new WeChatAdapter(process.env.WECHAT_BASE_URL || DEFAULT_WECHAT_BASE_URL);
    wechatAdapter.setAuth(
      process.env.WECHAT_TOKEN,
      process.env.WECHAT_BASE_URL || DEFAULT_WECHAT_BASE_URL,
      process.env.WECHAT_ACCOUNT_ID,
    );
    router.registerAdapter(wechatAdapter);
  } else {
    console.log('⚠️  未设置 WECHAT_TOKEN，跳过微信');
  }

  // 4. 注册飞书适配器
  if (process.env.FEISHU_APP_ID && process.env.FEISHU_APP_SECRET) {
    const feishuAdapter = new FeishuAdapter({
      appId: process.env.FEISHU_APP_ID,
      appSecret: process.env.FEISHU_APP_SECRET,
    });

    await feishuAdapter.authenticate();
    router.registerAdapter(feishuAdapter);
  } else {
    console.log('⚠️  未设置飞书配置，跳过飞书');
  }

  if (!process.env.WECHAT_TOKEN && !(process.env.FEISHU_APP_ID && process.env.FEISHU_APP_SECRET)) {
    throw new Error(
      `没有可用的平台配置。请先填写 ${ENV_PATH}，或运行 \`npm run setup:wechat\`。`,
    );
  }

  // 5. 启动路由器
  console.log('');
  await router.start();

  // 6. 优雅退出
  process.on('SIGINT', () => {
    console.log('\n收到退出信号，正在关闭...');
    router.stop();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    console.log('\n收到终止信号，正在关闭...');
    router.stop();
    process.exit(0);
  });
}

async function main() {
  const [command, target] = process.argv.slice(2);

  if (command === 'setup' && target === 'wechat') {
    await setupWeChat();
    return;
  }

  if (!command || command === 'start') {
    await startBridge();
    return;
  }

  console.log('用法:');
  console.log('  npm start');
  console.log('  npm run setup:wechat');
  throw new Error(`不支持的命令: ${[command, target].filter(Boolean).join(' ')}`);
}

// 运行
main().catch((error) => {
  console.error('❌ 启动失败:', error instanceof Error ? error.message : error);
  process.exit(1);
});

// 导出核心类
export { MessageRouter } from './router.js';
export { WeChatAdapter } from './adapters/wechat.js';
export { FeishuAdapter } from './adapters/feishu.js';
export { ClaudeCodeAgent } from './agents/claude.js';
export * from './types.js';
