# Agent 接入指南

本项目支持多种 AI Agent，您可以使用内置的 Agent 或创建自定义 Agent。

---

## 内置 Agent

### 1. Codex Agent ⭐

**推荐使用**。Codex Agent 使用 CLI 进程外调用方式，提供更好的资源隔离和超时控制。

#### 特点

- ✅ 进程外执行 - 更好的资源隔离
- ✅ 沙箱模式 - read-only / workspace-write
- ✅ JSON 事件流 - 丰富的状态信息
- ✅ 会话恢复 - 支持 resume 命令
- ✅ 临时文件输出 - 支持大响应

#### 使用方法

```typescript
import { MessageRouter, WeChatAdapter, CodexAgent } from 'im-agent-bridge';

// 创建 Codex Agent
const agent = new CodexAgent();

// 创建路由器
const router = new MessageRouter(agent, {
  workingDirectory: '/path/to/project',
  permissionMode: 'acceptEdits',  // 或 'default', 'plan', 'auto'
  model: 'claude-sonnet-4',       // 可选
});

// 注册适配器并启动
const wechat = new WeChatAdapter();
wechat.setAuth(token, baseUrl, accountId);
router.registerAdapter(wechat);

await router.start();
```

#### 前置要求

确保 `codex` CLI 已安装并在 PATH 中：

```bash
# 检查 Codex CLI
which codex

# 测试运行
codex --version
```

#### 权限模式映射

| 配置模式 | Codex 沙箱模式 | 说明 |
|---------|---------------|------|
| `default` | `read-only` | 只读，不修改文件 |
| `plan` | `read-only` | 只读，适合规划和分析 |
| `acceptEdits` | `workspace-write` | 可写，自动接受编辑 |
| `auto` | `workspace-write` | 可写，自动执行所有操作 |

#### 工作原理

```
用户消息
  ↓
构建提示 (注入上下文)
  ↓
spawn('codex', args)
  ├─ --json (JSON 事件流)
  ├─ --sandbox (沙箱模式)
  ├─ -o outputFile (临时文件)
  └─ resume sessionId (会话恢复)
  ↓
解析 JSON 事件流
  ├─ thread.started → 提取 thread_id
  └─ item.completed → 提取响应
  ↓
读取输出文件
  ↓
返回响应
```

---

### 2. Claude Code Agent

使用 Anthropic Claude Agent SDK 的官方实现。

#### 特点

- ✅ 进程内 SDK 调用 - 更轻量
- ✅ 流式响应 - 实时输出
- ✅ 官方 SDK - 完整支持
- ✅ 权限模式 - 直接映射 SDK 枚举

#### 使用方法

```typescript
import { MessageRouter, WeChatAdapter, ClaudeCodeAgent } from 'im-agent-bridge';

// 创建 Claude Code Agent
const agent = new ClaudeCodeAgent();

// 创建路由器
const router = new MessageRouter(agent, {
  workingDirectory: '/path/to/project',
  permissionMode: 'default',
  model: 'claude-sonnet-4',
});

// 注册适配器并启动
const wechat = new WeChatAdapter();
wechat.setAuth(token, baseUrl, accountId);
router.registerAdapter(wechat);

await router.start();
```

#### 前置要求

需要安装 Claude Agent SDK：

```bash
npm install @anthropic-ai/claude-agent-sdk
```

需要 Anthropic API Key：

```bash
export ANTHROPIC_API_KEY=your_api_key
```

#### 权限模式映射

| 配置模式 | SDK 权限模式 | 说明 |
|---------|-------------|------|
| `default` | `default` | 默认，每个工具需确认 |
| `plan` | `plan` | 计划模式 |
| `acceptEdits` | `acceptEdits` | 自动接受编辑 |
| `auto` | `bypassPermissions` | 绕过所有权限检查 |

#### 工作原理

```
用户消息
  ↓
调用 query() SDK
  ├─ prompt: 用户消息
  ├─ options: { cwd, model, permissionMode, resume }
  └─ 流式响应
  ↓
for await (msg of result)
  ├─ 提取 session_id
  ├─ type: 'assistant' → 收集文本
  └─ type: 'result' → 处理结果/错误
  ↓
返回响应
```

---

## Agent 对比

| 维度 | Codex Agent | Claude Code Agent |
|------|-------------|-------------------|
| **调用方式** | 进程外 CLI | 进程内 SDK |
| **依赖** | Codex CLI | Claude Agent SDK + API Key |
| **资源隔离** | ⭐⭐⭐⭐⭐ 独立进程 | ⭐⭐⭐ 共享进程 |
| **超时控制** | ⭐⭐⭐⭐⭐ 进程级 | ⭐⭐⭐ 依赖 SDK |
| **输出大小** | ⭐⭐⭐⭐⭐ 临时文件 | ⭐⭐⭐ 内存限制 |
| **响应方式** | JSON 事件 + 文件 | 流式 API |
| **会话恢复** | resume 命令 | resume 参数 |
| **启动速度** | ⭐⭐⭐ 进程启动 | ⭐⭐⭐⭐⭐ 直接调用 |
| **推荐场景** | 生产环境 | 开发测试 |

**总结**:
- 生产环境推荐 **Codex Agent** (更稳定、更可控)
- 开发测试推荐 **Claude Code Agent** (更快速、更轻量)

---

## 自定义 Agent

### 实现 Agent 接口

```typescript
import type { Agent, UnifiedMessage, Session, AgentResponse } from 'im-agent-bridge';

export class MyCustomAgent implements Agent {
  readonly name = 'my-custom-agent';

  async process(
    message: UnifiedMessage,
    session: Session
  ): Promise<AgentResponse> {
    try {
      // 1. 从 session 获取上下文
      const workingDir = session.workingDirectory;
      const chatHistory = session.chatHistory;
      const permissionMode = session.permissionMode;

      // 2. 调用您的 AI 服务
      const response = await yourAIService.query({
        prompt: message.text,
        context: chatHistory,
        workingDirectory: workingDir,
      });

      // 3. 更新会话历史
      session.chatHistory.push(
        { role: 'user', content: message.text || '', timestamp: message.timestamp },
        { role: 'assistant', content: response, timestamp: Date.now() }
      );

      // 限制历史长度
      if (session.chatHistory.length > 20) {
        session.chatHistory = session.chatHistory.slice(-20);
      }

      // 4. 返回响应
      return {
        text: response,
        success: true,
        sessionId: yourSessionId,  // 可选
      };
    } catch (error: any) {
      return {
        text: `⚠️ 处理出错: ${error.message}`,
        success: false,
        error: error.message,
      };
    }
  }
}
```

### 使用自定义 Agent

```typescript
import { MessageRouter, WeChatAdapter } from 'im-agent-bridge';
import { MyCustomAgent } from './agents/my-custom';

// 创建自定义 Agent
const agent = new MyCustomAgent();

// 创建路由器
const router = new MessageRouter(agent, {
  workingDirectory: process.cwd(),
  permissionMode: 'default',
});

// 注册适配器
const wechat = new WeChatAdapter();
wechat.setAuth(token, baseUrl, accountId);
router.registerAdapter(wechat);

// 启动
await router.start();
```

---

## 高级技巧

### 1. 条件 Agent 选择

根据消息内容选择不同的 Agent：

```typescript
class RouterAgent implements Agent {
  readonly name = 'router';

  private codex = new CodexAgent();
  private claude = new ClaudeCodeAgent();

  async process(message: UnifiedMessage, session: Session): Promise<AgentResponse> {
    // 根据消息内容路由
    if (message.text?.includes('代码')) {
      return this.codex.process(message, session);
    } else {
      return this.claude.process(message, session);
    }
  }
}
```

### 2. Agent 链

组合多个 Agent：

```typescript
class ChainAgent implements Agent {
  readonly name = 'chain';

  async process(message: UnifiedMessage, session: Session): Promise<AgentResponse> {
    // 第一步：用 Agent A 分析
    const analysis = await agentA.process(message, session);

    // 第二步：用 Agent B 处理
    const result = await agentB.process({
      ...message,
      text: `基于分析: ${analysis.text}\n\n处理: ${message.text}`,
    }, session);

    return result;
  }
}
```

### 3. 缓存响应

添加缓存层：

```typescript
class CachedAgent implements Agent {
  readonly name = 'cached';
  private cache = new Map<string, AgentResponse>();
  private baseAgent: Agent;

  constructor(baseAgent: Agent) {
    this.baseAgent = baseAgent;
  }

  async process(message: UnifiedMessage, session: Session): Promise<AgentResponse> {
    const key = `${session.id}:${message.text}`;

    // 检查缓存
    if (this.cache.has(key)) {
      console.log('命中缓存');
      return this.cache.get(key)!;
    }

    // 调用基础 Agent
    const response = await this.baseAgent.process(message, session);

    // 存入缓存
    this.cache.set(key, response);

    return response;
  }
}
```

### 4. 错误重试

添加自动重试：

```typescript
class RetryAgent implements Agent {
  readonly name = 'retry';
  private baseAgent: Agent;
  private maxRetries = 3;

  constructor(baseAgent: Agent) {
    this.baseAgent = baseAgent;
  }

  async process(message: UnifiedMessage, session: Session): Promise<AgentResponse> {
    for (let i = 0; i < this.maxRetries; i++) {
      try {
        const response = await this.baseAgent.process(message, session);
        if (response.success) {
          return response;
        }
      } catch (error: any) {
        console.error(`尝试 ${i + 1} 失败:`, error);
        if (i === this.maxRetries - 1) {
          return {
            text: `重试 ${this.maxRetries} 次后失败: ${error.message}`,
            success: false,
            error: error.message,
          };
        }
        // 指数退避
        await new Promise(resolve => setTimeout(resolve, Math.pow(2, i) * 1000));
      }
    }

    return {
      text: '处理失败',
      success: false,
    };
  }
}
```

---

## 最佳实践

### 1. 错误处理

总是返回有意义的错误消息：

```typescript
try {
  // 处理逻辑
} catch (error: any) {
  return {
    text: `⚠️ 处理出错: ${error.message || '未知错误'}`,
    success: false,
    error: error.message,
  };
}
```

### 2. 会话管理

保持会话历史精简：

```typescript
// 添加到历史
session.chatHistory.push(userMsg, assistantMsg);

// 限制长度
if (session.chatHistory.length > 20) {
  session.chatHistory = session.chatHistory.slice(-20);
}
```

### 3. 上下文注入

为 Agent 提供明确的上下文：

```typescript
const prompt = `
你正在 IM 聊天环境中工作。
- 平台: ${session.platform}
- 工作目录: ${session.workingDirectory}
- 权限模式: ${session.permissionMode}

用户消息: ${message.text}
`.trim();
```

### 4. 超时控制

设置合理的超时：

```typescript
const timeoutMs = 60_000; // 60 秒
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), timeoutMs);

try {
  const response = await fetch(apiUrl, { signal: controller.signal });
  // 处理响应
} finally {
  clearTimeout(timer);
}
```

---

## 故障排查

### Codex Agent

**问题**: `codex: command not found`

**解决**:
```bash
# 检查 Codex 是否安装
which codex

# 如果未安装，按照 Codex 文档安装
```

**问题**: 权限不足

**解决**:
```bash
# 检查工作目录权限
ls -la /path/to/workingDirectory

# 确保 Codex 有读/写权限
chmod 755 /path/to/workingDirectory
```

### Claude Code Agent

**问题**: `ANTHROPIC_API_KEY not found`

**解决**:
```bash
export ANTHROPIC_API_KEY=your_api_key
```

**问题**: SDK 版本不兼容

**解决**:
```bash
npm install @anthropic-ai/claude-agent-sdk@latest
```

---

## 相关文档

- [微信接入指南](./wechat-guide.md)
- [飞书接入指南](./feishu-guide.md)
- [快速开始](../README.md#-快速开始)

---

*最后更新: 2026-04-09*
