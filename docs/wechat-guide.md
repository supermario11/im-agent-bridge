# 微信接入指南

## 前提条件

- 可使用微信扫码绑定
- Node.js 18+ 环境
- 了解基本的命令行操作

---

## 第一步：安装项目

```bash
# 克隆项目
git clone <im-agent-bridge-repo>
cd im-agent-bridge

# 安装依赖
npm install

# 构建项目
npm run build
```

---

## 第二步：扫码绑定微信

运行：

```bash
npm run setup:wechat
```

默认会进入 `scan` 模式：
1. 请求二维码
2. 打开二维码图片，或在无图形界面的 Linux 终端里直接输出二维码
3. 用微信扫码确认
4. 自动拿到 `WECHAT_TOKEN` 和 `WECHAT_ACCOUNT_ID`
5. 写入项目根目录的 `.env`

如果你已经有现成 token，也可以在向导里选择 `manual` 模式手工填写。

---

## 第三步：配置 Token

### 方式 1：交互式配置（推荐）

```bash
npm run setup:wechat
```

这会启动配置向导：
1. 默认扫码获取 `WECHAT_TOKEN`
2. 自动获取 `WECHAT_ACCOUNT_ID`
3. 提示输入 `WECHAT_BASE_URL`（可选，默认 https://ilinkai.weixin.qq.com）
4. 提示输入 `WORKING_DIR`（可选，Claude 工作目录）
5. 提示输入 `PERMISSION_MODE`（可选，默认 default）
6. 自动写入项目根目录的 `.env` 文件

### 方式 2：手动编辑 .env

```bash
# 复制示例文件
cp .env.example .env

# 编辑 .env，填入你的配置
nano .env  # 或使用其他编辑器
```

`.env` 文件内容：
```bash
WECHAT_TOKEN=扫码后获取的token
WECHAT_ACCOUNT_ID=扫码后获取的bot账号id
WECHAT_BASE_URL=https://ilinkai.weixin.qq.com
WORKING_DIR=/path/to/your/project
PERMISSION_MODE=default
```

**环境变量说明**：

| 变量 | 必填 | 说明 | 默认值 |
|------|------|------|--------|
| `WECHAT_TOKEN` | ✅ | Bot Token | - |
| `WECHAT_ACCOUNT_ID` | ✅ | Bot 账号 ID，用于回发消息 | - |
| `WECHAT_BASE_URL` | ❌ | API 地址 | https://ilinkai.weixin.qq.com |
| `WORKING_DIR` | ❌ | Claude 工作目录 | 当前目录 |
| `PERMISSION_MODE` | ❌ | 权限模式 (default/acceptEdits/plan/auto) | default |

---

## 第四步：选择 Agent

默认使用 Codex Agent。如果需要使用 Claude Code Agent，修改 `src/main.ts`:

```typescript
// 使用 Codex (默认)
import { CodexAgent } from './agents/codex.js';
const agent = new CodexAgent();

// 或使用 Claude Code
import { ClaudeCodeAgent } from './agents/claude.js';
const agent = new ClaudeCodeAgent();
```

详见 [Agent 接入指南](./agents.md)。

---

## 第五步：启动服务

### 方式 1：直接启动

```bash
npm start
```

### 方式 2：守护进程（推荐）

```bash
# macOS
npm run daemon -- start
npm run daemon -- status
npm run daemon -- logs
```

### 方式 3：Docker

```bash
# 构建镜像
docker build -t im-agent-bridge .

# 运行
docker run -d \
  --name im-agent-bridge \
  -e WECHAT_TOKEN=your_token \
  -v $(pwd)/data:/app/data \
  im-agent-bridge
```

---

## 第六步：测试连接

启动成功后，你会看到：

```
🚀 IM Agent Bridge 启动中...

✅ 已注册 wechat 适配器

🚀 消息路由器已启动，监听 1 个平台
👂 开始监听 wechat 消息...
🔄 微信长轮询已启动
```

### 发送测试消息

1. 在微信中找到你的 Bot
2. 发送消息：`你好`
3. 等待 Codex 回复

**预期响应**：

```
会收到一条正常文本回复；如果处理较慢，可能会先收到：
正在处理，请稍候...
```

---

## 微信内置命令

在微信里可直接发送：

- `/help`
- `/status`
- `/clear`
- `/cwd`
- `/cwd <path>`
- `/model`
- `/model <name>`
- `/permission`
- `/permission <mode>`

---

## 会话持久化

所有微信会话自动保存到 `.im-agent-bridge/sessions/` 目录：

```bash
.im-agent-bridge/
└── sessions/
    ├── wechat_user123.json
    └── wechat_user456.json
```

每个会话文件包含：
- 聊天历史
- Agent 会话 ID (用于恢复)
- 工作目录
- 权限模式
- 创建和最后活跃时间

**服务重启后，用户的所有上下文都会自动恢复**。

如果文件存储失败（如权限不足），系统会自动降级到内存存储，不影响服务可用性。

---

## 智能提示

当 Agent 处理超过 1.5 秒时，会自动向用户发送"正在处理，请稍候..."提示：

- ⚡ 快速响应（<1.5秒）不打扰用户
- 🕐 30 秒冷却期，避免频繁提示
- ✅ 处理完成立即取消定时器

您可以在 [router.ts](/Users/xiaoyang/Documents/im-agent-bridge/src/router.ts) 中调整这些参数。

---

## 并发控制

当用户发送新消息时，自动取消正在处理的旧查询：

```
用户: "帮我写个排序函数"
Bot: [开始处理...]
用户: "算了，换个简单的问题"
Bot: [自动取消第一个查询，优先处理新消息]
```

这确保：
- ✅ 新消息优先处理
- ✅ 节省计算资源
- ✅ 更快的响应时间

---

## 高级配置

### 1. 自定义 Agent

编辑 `src/main.ts`：

```typescript
import { CustomAgent } from './agents/custom.js';

// 使用自定义 Agent
const agent = new CustomAgent();
const router = new MessageRouter(agent);
```

### 2. 权限模式

在 `.env` 中配置：

```bash
# 权限模式
# - default: 每个工具都需要确认
# - acceptEdits: 自动允许编辑类工具
# - plan: 计划模式
# - auto: 自动允许所有工具（危险！）
PERMISSION_MODE=default
```

### 3. 自定义工作目录

```bash
# 为不同用户设置不同的工作目录
WORKING_DIR=/projects/user123
```

---

## 常见问题

### Q1: 长轮询超时

**症状**：
```
微信长轮询错误: Request timeout
🔄 3秒后重试...
```

**解决方案**：
- 检查网络连接
- 确认 Token 有效
- 查看防火墙设置

### Q2: 会话过期

**症状**：
```
⚠️ 微信会话已过期，请重新扫码
```

**解决方案**：
```bash
# 重新扫码绑定
npm run setup:wechat

# 重启服务
npm start
```

### Q3: 消息重复

**原因**：网络不稳定导致长轮询重试

**解决方案**：项目已内置去重机制，无需处理

### Q4: Token 无效

**症状**：
```
HTTP 401: Unauthorized
```

**解决方案**：
1. 检查 Token 是否正确
2. 确认 Token 未过期
3. 重新运行 `npm run setup:wechat`

---

## 消息流程详解

```
用户发送微信消息
  ↓
微信服务器
  ↓
HTTP 长轮询 (35秒超时)
  ↓
WeChatAdapter.receiveMessages()
  ↓
转换为 UnifiedMessage
  ↓
MessageRouter.handleMessage()
  ↓
ClaudeCodeAgent.process()
  ↓
调用 Claude Agent SDK
  ↓
生成响应
  ↓
WeChatAdapter.sendMessage()
  ↓
微信服务器
  ↓
用户收到回复
```

---

## 性能优化

### 1. 并发控制

项目自动处理并发：

- 新消息到达时，自动取消旧查询
- 避免多个 Claude 查询同时运行
- 响应更及时

### 2. 消息去重

- 使用 Set 存储最近 1000 个消息 ID
- 自动淘汰老消息
- 防止重复处理

### 3. 错误重试

- 前 3 次失败：3 秒后重试
- 3 次以上：30 秒后重试
- 指数退避策略

---

## 监控和日志

### 查看运行日志

```bash
# 实时日志
tail -f logs/app.log

# 错误日志
tail -f logs/error.log
```

### 监控指标

```bash
# 查看统计
curl http://localhost:3000/stats

# 输出示例
{
  "platforms": 1,
  "sessions": 5,
  "activeProcessing": 1,
  "uptime": 3600
}
```

---

## 生产部署

### 使用 PM2

```bash
# 安装 PM2
npm install -g pm2

# 启动
pm2 start dist/main.js --name "wechat-bridge" \
  --env production \
  --max-memory-restart 500M

# 查看日志
pm2 logs wechat-bridge

# 监控
pm2 monit

# 设置开机启动
pm2 startup
pm2 save
```

### 使用 systemd

创建 `/etc/systemd/system/im-agent-bridge.service`：

```ini
[Unit]
Description=IM Agent Bridge
After=network.target

[Service]
Type=simple
User=your_user
WorkingDirectory=/path/to/im-agent-bridge
Environment=NODE_ENV=production
Environment=WECHAT_TOKEN=your_token
ExecStart=/usr/bin/node dist/main.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

启动：

```bash
sudo systemctl enable im-agent-bridge
sudo systemctl start im-agent-bridge
sudo systemctl status im-agent-bridge
```

---

## 安全建议

1. **保护 Token**
   - 不要将 Token 提交到 Git
   - 使用环境变量
   - 定期轮换 Token

2. **网络安全**
   - 仅允许信任的 IP 访问
   - 使用防火墙规则
   - 启用 HTTPS

3. **权限控制**
   - 使用 `default` 权限模式
   - 不要使用 `auto` ���式在生产环境
   - 定期审计操作日志

---

## 下一步

- ✅ 微信接入完成
- ⏳ [飞书接入指南](./feishu-guide.md)
- ⏳ [自定义 Agent](./custom-agent.md)
- ⏳ [部署到云服务器](./deployment.md)

---

## 获取帮助

- GitHub Issues: <repo-url>/issues
- 文档: <repo-url>/docs
- 示例: <repo-url>/examples

---

*最后更新: 2025-04-08*
