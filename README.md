# IM Agent Bridge

**通用 IM 到 AI Agent 的桥接系统**

支持微信、飞书等多个 IM 平台，可接入任何 AI Agent（Claude Code、GPT-4 等）。

## ✨ 特性

- 🔌 **插件化架构** - 轻松添加新平台和新 Agent
- 🔄 **统一消息格式** - 所有平台使用相同的消息接口
- 🚀 **并发处理** - 多平台同时监听，智能并发控制
- 💬 **会话管理** - 自动管理多用户会话状态
- 🛡️ **类型安全** - 完整的 TypeScript 类型定义
- 📦 **零依赖核心** - 核心逻辑无额外依赖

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
         │   (Claude Code / GPT-4)      │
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

### 2. 配置

创建 `.env` 文件：

```bash
# 微信
WECHAT_TOKEN=your_wechat_bot_token

# 飞书
FEISHU_APP_ID=your_app_id
FEISHU_APP_SECRET=your_app_secret

# 工作目录（可选）
WORKING_DIR=/path/to/your/project
```

### 3. 启动

```bash
npm start
```

## 📖 使用示例

### 基础使用

```typescript
import { MessageRouter, WeChatAdapter, ClaudeCodeAgent } from 'im-agent-bridge';

// 1. 创建 Agent
const agent = new ClaudeCodeAgent();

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
