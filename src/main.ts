// ============================================================================
// 主入口
// ============================================================================

import { MessageRouter } from './router.js';
import { WeChatAdapter } from './adapters/wechat.js';
import { FeishuAdapter } from './adapters/feishu.js';
import { ClaudeCodeAgent } from './agents/claude.js';

/**
 * 示例：同时接入微信和飞书
 */
async function main() {
  console.log('🚀 IM Agent Bridge 启动中...\n');

  // 1. 创建 Agent
  const agent = new ClaudeCodeAgent();

  // 2. 创建路由器
  const router = new MessageRouter(agent, {
    workingDirectory: process.cwd(),
    permissionMode: 'default',
  });

  // 3. 注册微信适配器
  if (process.env.WECHAT_TOKEN) {
    const wechatAdapter = new WeChatAdapter();
    wechatAdapter.setAuth(process.env.WECHAT_TOKEN);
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

// 运行
main().catch((error) => {
  console.error('❌ 启动失败:', error);
  process.exit(1);
});

// 导出核心类
export { MessageRouter } from './router.js';
export { WeChatAdapter } from './adapters/wechat.js';
export { FeishuAdapter } from './adapters/feishu.js';
export { ClaudeCodeAgent } from './agents/claude.js';
export * from './types.js';
