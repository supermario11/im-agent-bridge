# IM Agent Bridge

**通用 IM 到 AI Agent 的桥接系统**

支持微信、飞书等多个 IM 平台，可接入任何 AI Agent（Codex、Claude Code、GPT-4 等）。

## ✨ 特性

- 🔌 **插件化架构** - 轻松添加新平台和新 Agent
- 🔄 **统一消息格式** - 所有平台使用相同的消息接口
- 🚀 **并发处理** - 多平台同时监听，智能并发控制
- 💬 **会话管理** - 自动管理多用户会话状态，支持持久化存储
- 🛡️ **类型安全** - 完整的 TypeScript 类型定义
- 📦 **零依赖核心** - 核心逻辑无额外依赖
- 🤖 **多 Agent 支持** - 内置 Claude Code 和 Codex 支持
- 💾 **会话持久化** - 服务重启后自动恢复会话
- ⚡ **智能提示** - 处理延迟自动发送"正在处理"提示

## 🏗️ 架构

```
┌──────────────────────────────────────────────┐
│            IM 平台                            │
│    (微信 / 飞书 / 钉钉 / ...)                 │
└───────────────┬──────────────────────────────┘
                │
                ▼
┌──────────────────────────────────────────────┐
│         Platform Adapters                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │  WeChat  │  │  Feishu  │  │ DingTalk │   │
│  └─────┬────┘  └─────┬────┘  └─────┬────┘   │
└────────┼─────────────┼─────────────┼─────────┘
         │             │             │
         └─────────────▼─────────────┘
                       │
         ┌─────────────▼─────────────┐
         │      Message Router       │
         │   - 消息规范化             │
         │   - 会话管理               │
         │   - 并发控制               │
         └─────────────┬─────────────┘
                       │
                       ▼
         ┌─────────────────────────────┐
         │         AI Agent             │
         │  (Codex / Claude Code)       │
         └─────────────────────────────┘
```

## 🚀 快速开始

### 1. 安装

```bash
git clone <this-repo>
cd im-agent-bridge
npm install
npm run build
```

### 2. 配置微信（推荐扫码方式）

运行交互式配置向导：

```bash
npm run setup:wechat
```

选择 `scan` 模式，用微信扫码即可自动获取 Token 并写入 `.env` 文件。

**或者手动创建 `.env` 文件**：

```bash
# 微信
WECHAT_TOKEN=your_wechat_bot_token
WECHAT_ACCOUNT_ID=your_account_id

# 飞书
FEISHU_APP_ID=your_app_id
FEISHU_APP_SECRET=your_app_secret

# 可选配置
WORKING_DIR=/path/to/your/project
PERMISSION_MODE=default
```

### 3. 启动

```bash
npm start
```

### 4. 后台运行（macOS）

```bash
npm run daemon -- start
npm run daemon -- status
npm run daemon -- logs
```

可用后台命令：
- `npm run daemon -- start`
- `npm run daemon -- stop`
- `npm run daemon -- restart`
- `npm run daemon -- status`
- `npm run daemon -- logs`

## 📖 使用示例

### 基础使用

```typescript
import { MessageRouter, WeChatAdapter, CodexAgent } from 'im-agent-bridge';

// 1. 创建 Agent
const agent = new CodexAgent();

// 2. 创建路由器
const router = new MessageRouter(agent, {
  workingDirectory: process.cwd(),
  permissionMode: 'default',
});

// 3. 注册微信适配器
const wechatAdapter = new WeChatAdapter();
wechatAdapter.setAuth(process.env.WECHAT_TOKEN!);
router.registerAdapter(wechatAdapter);

// 4. 启动
await router.start();
```

### 同时支持多平台

```typescript
// 注册微信
const wechatAdapter = new WeChatAdapter();
wechatAdapter.setAuth(wechatToken);
router.registerAdapter(wechatAdapter);

// 注册飞书
const feishuAdapter = new FeishuAdapter({
  appId: feishuAppId,
  appSecret: feishuAppSecret,
});
await feishuAdapter.authenticate();
router.registerAdapter(feishuAdapter);

// 一个命令，监听所有平台
await router.start();
```

### 自定义 Agent

```typescript
import type { Agent, UnifiedMessage, Session, AgentResponse } from 'im-agent-bridge';

class MyCustomAgent implements Agent {
  readonly name = 'my-agent';

  async process(
    message: UnifiedMessage,
    session: Session
  ): Promise<AgentResponse> {
    // 自定义处理逻辑
    const response = await yourAIService.query(message.text);

    return {
      text: response,
      success: true,
    };
  }
}

// 使用自定义 Agent
const router = new MessageRouter(new MyCustomAgent());
```

### 使用 Claude Code Agent

```typescript
import { MessageRouter, WeChatAdapter, ClaudeCodeAgent } from 'im-agent-bridge';

// 使用 Claude Code Agent
const agent = new ClaudeCodeAgent();
const router = new MessageRouter(agent, {
  workingDirectory: '/path/to/project',
  permissionMode: 'acceptEdits',  // 自动接受编辑
});

// 注册微信
const wechat = new WeChatAdapter();
wechat.setAuth(token, baseUrl, accountId);
router.registerAdapter(wechat);

await router.start();
```

## 微信命令

当前微信里可直接使用：

- `/help` 查看命令帮助
- `/status` 查看当前会话状态
- `/clear` 清空当前会话上下文
- `/cwd` 查看当前工作目录
- `/cwd <path>` 切换工作目录
- `/model` 查看当前模型
- `/model <name>` 切换模型
- `/permission` 查看当前权限模式
- `/permission <mode>` 切换权限模式

### 添加回调

```typescript
const router = new MessageRouter(agent, config, {
  onBeforeProcess: async (message) => {
    console.log('收到消息:', message.text);
  },

  onAfterProcess: async (message, response) => {
    console.log('响应:', response.text);
  },

  onError: async (error, message) => {
    console.error('处理失败:', error);
  },
});
```

## 🔌 扩展新平台

实现 `IMAdapter` 接口：

```typescript
import type { IMAdapter, UnifiedMessage, AuthResult, SendResult } from 'im-agent-bridge';

class MyPlatformAdapter implements IMAdapter {
  readonly platform = 'myplatform';

  async authenticate(): Promise<AuthResult> {
    // 实现认证逻辑
  }

  async *receiveMessages(): AsyncGenerator<UnifiedMessage> {
    // 实现消息接收（长轮询或 WebSocket）
    while (running) {
      const messages = await fetchMessages();
      for (const msg of messages) {
        yield toUnifiedMessage(msg);
      }
    }
  }

  async sendMessage(message: UnifiedMessage): Promise<SendResult> {
    // 实现消息发送
  }

  // ... 其他方法
}
```

## 🆕 新功能

### 会话持久化

所有会话自动保存到 `.im-agent-bridge/sessions/` 目录，服务重启后自动恢复：

```typescript
// 无需额外配置，自动启用
const router = new MessageRouter(agent);
await router.start();

// 重启后，用户的聊天历史和 Agent 会话 ID 都会恢复
```

如果文件存储失败，会自动降级到内存存储，保证服务可用性。

### 智能处理提示

当 Agent 处理超过 1.5 秒时，自动向用户发送"正在处理，请稍候..."提示：

- **延迟发送**: 快速响应不打扰用户
- **冷却期**: 30 秒内不重复提示
- **自动清理**: 处理完成立即取消定时器

### 后台服务

macOS 下会使用 `launchd`，配置文件位于：

```bash
~/Library/LaunchAgents/com.xiaoyang.im-agent-bridge.plist
```

日志位于：

```bash
.im-agent-bridge/logs/daemon.out.log
.im-agent-bridge/logs/daemon.err.log
```

### 并发控制

当用户发送新消息时，自动取消正在处理的旧查询：

```typescript
// 用户发送: "帮我写个函数"
// Agent 开始处理...
// 用户又发送: "算了，不用了"
// → 自动取消第一个查询，优先处理新消息
```

### 权限模式

支持 4 种权限模式：

- `default`: 每个工具都需要确认（最安全）
- `acceptEdits`: 自动允许编辑类工具
- `plan`: 只读模式，不修改文件
- `auto`: 自动允许所有工具（危险，仅开发环境）

```bash
# .env 文件
PERMISSION_MODE=acceptEdits
```

## 📝 核心概念

### UnifiedMessage

所有平台的消息都转换为统一格式：

```typescript
interface UnifiedMessage {
  id: string;              // 消息 ID
  platform: Platform;      // 来源平台
  userId: string;          // 发送者 ID
  chatId: string;          // 会话 ID
  type: MessageType;       // 消息类型
  text?: string;           // 文本内容
  timestamp: number;       // 时间戳
  contextToken?: string;   // 上下文令牌
  raw: any;                // 原始数据
}
```

### Session

会话管理：

```typescript
interface Session {
  id: string;                    // 会话 ID
  platform: Platform;            // 平台
  state: SessionState;           // 状态
  workingDirectory: string;      // 工作目录
  chatHistory: Message[];        // 聊天历史
  sdkSessionId?: string;         // Agent 会话 ID
  // ...
}
```

### IMAdapter

适配器接口：

```typescript
interface IMAdapter {
  readonly platform: Platform;
  authenticate(): Promise<AuthResult>;
  receiveMessages(): AsyncGenerator<UnifiedMessage>;
  sendMessage(message: UnifiedMessage): Promise<SendResult>;
  uploadMedia(file: Buffer, type: MediaType): Promise<string>;
  downloadMedia(mediaId: string): Promise<Buffer>;
  stop(): void;
}
```

## 🛠️ 开发

```bash
# 开发模式（监听文件变化）
npm run dev

# 构建
npm run build

# 启动
npm start
```

## 🤝 贡献

欢迎贡献！请：

1. Fork 项目
2. 创建特性分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 开启 Pull Request

## 📄 许可

MIT License

## 🙏 致谢

- [wechat-claude-code](https://github.com/Wechat-ggGitHub/wechat-claude-code) - 微信协议参考
- [Claude Agent SDK](https://github.com/anthropics/claude-agent-sdk) - Agent SDK
- Claude Evolution Framework - 提供哲学指导

---

**从一个平台到所有平台，从一个 Agent 到任意 Agent** 🚀
