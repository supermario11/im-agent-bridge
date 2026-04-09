# 飞书接入指南

## 前提条件

- 拥有飞书企业账号（或个人账号）
- 有创建飞书应用的权限
- Node.js 18+ 环境

---

## 第一步：创建飞书应用

### 1.1 访问飞书开放平台

访问：https://open.feishu.cn/app

### 1.2 创建企业自建应用

1. 点击 **「创建企业自建应用」**
2. 填写应用信息：
   - **应用名称**：IM Agent Bridge
   - **应用描述**：AI Agent 消息桥接
   - **应用图标**：上传图标（可选）

3. 创建成功后，记录：
   - **App ID**
   - **App Secret**

### 1.3 配置应用权限

进入 **「权限管理」** 页面，添加以下权限：

**必需权限**：
- ✅ `im:message` - 获取与发送单聊、群组消息
- ✅ `im:message:send_as_bot` - 以应用身份发消息
- ✅ `im:chat` - 获取群组信息

**可选权限**：
- `im:chat:write` - 创建群聊
- `im:message.file` - 读取与上传文件
- `im:message.image` - 读取与上传图片

添加权限后，点击 **「申请权限」** 等待管理员审批。

### 1.4 启用事件订阅

1. 进入 **「事件订阅」** 页面
2. 选择 **「WebSocket」** 模式（推荐）
3. 订阅以下事件：
   - `im.message.receive_v1` - 接收消息
   - `im.message.message_read_v1` - 消息已读（可选）

---

## 第二步：安装项目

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

## 第三步：配置环境变量

创建 `.env` 文件：

```bash
# 飞书配置
FEISHU_APP_ID=cli_a1b2c3d4e5f6g7h8
FEISHU_APP_SECRET=your_app_secret_here

# 工作目录（Claude Code 工作目录）
WORKING_DIR=/path/to/your/project

# 权限模式（可选）
PERMISSION_MODE=default
```

**环境变量说明**：

| 变量 | 必填 | 说明 | 获取方式 |
|------|------|------|----------|
| `FEISHU_APP_ID` | ✅ | 应用 ID | 飞书开放平台 - 凭证与基础信息 |
| `FEISHU_APP_SECRET` | ✅ | 应用密钥 | 飞书开放平台 - 凭证与基础信息 |
| `WORKING_DIR` | ❌ | 工作目录 | 自定义 |
| `PERMISSION_MODE` | ❌ | 权限模式 | default/acceptEdits/plan/auto |

---

## 第四步：发布应用

### 4.1 设置可用范围

1. 进入 **「版本管理与发布」**
2. 点击 **「创建版本」**
3. 填写版本信息
4. 设置 **「可用性状态」**：
   - **所有员工**（推荐测试）
   - **部分员工**
   - **仅管理员**

### 4.2 发布版本

1. 点击 **「申请发布」**
2. 等待管理员审批
3. 审批通过后，应用可用

---

## 第五步：启动服务

### 方式 1：直接启动

```bash
npm start
```

### 方式 2：仅启动飞书

编辑 `src/main.ts`，注释微信部分：

```typescript
// 只启动飞书
if (process.env.FEISHU_APP_ID && process.env.FEISHU_APP_SECRET) {
  const feishuAdapter = new FeishuAdapter({
    appId: process.env.FEISHU_APP_ID,
    appSecret: process.env.FEISHU_APP_SECRET,
  });

  await feishuAdapter.authenticate();
  router.registerAdapter(feishuAdapter);
}
```

### 方式 3：PM2 守护进程

```bash
pm2 start dist/main.js --name "feishu-bridge" \
  --env production \
  --max-memory-restart 500M
```

---

## 第六步：测试连接

启动成功后，你会看到：

```
🚀 IM Agent Bridge 启动中...

✅ 飞书认证成功
✅ 飞书 WebSocket 连接成功
✅ 已注册 feishu 适配器

🚀 消息路由器已启动，监听 1 个平台
👂 开始监听 feishu 消息...
🔄 飞书 WebSocket 监听已启动
```

### 添加机器人到群聊

1. 在飞书中创建群聊
2. 点击 **「设置」** → **「群机器人」**
3. 选择你的应用 **「IM Agent Bridge」**
4. 点击 **「添加」**

### 发送测试消息

在群聊中发送：

```
@IM Agent Bridge 你好
```

**预期响应**：

```
@用户名 你好！我是 Claude，通过 IM Agent Bridge 为你服务。
有什么可以帮助你的吗？
```

---

## 消息格式

### 文本消息

```json
{
  "type": "text",
  "content": {
    "text": "你好，Claude"
  }
}
```

### @提及

```json
{
  "type": "text",
  "content": {
    "text": "@Claude 帮我写个函数"
  }
}
```

### 图片消息（规划中）

```json
{
  "type": "image",
  "content": {
    "image_key": "img_v2_xxx"
  }
}
```

---

## 高级配置

### 1. WebSocket 心跳

项目自动处理心跳：

```typescript
ws.on('ping', () => {
  ws.pong();  // 自动响应
});
```

### 2. 断线重连

自动重连机制：

```typescript
ws.on('close', () => {
  if (running) {
    console.log('🔄 5秒后重新连接...');
    setTimeout(() => connectWebSocket(), 5000);
  }
});
```

### 3. 消息加密（可选）

如果需要加密，在飞书开放平台配置：

1. 进入 **「事件订阅」**
2. 启用 **「消息加密」**
3. 记录 **Encrypt Key**
4. 在代码中实现解密逻辑

---

## 飞书特有功能

### 1. 卡片消息

发送富文本卡片：

```typescript
await feishuAdapter.sendCard({
  chatId: message.chatId,
  card: {
    header: {
      title: { tag: 'plain_text', content: '✅ 任务完成' }
    },
    elements: [
      {
        tag: 'div',
        text: { tag: 'lark_md', content: '**结果**: 成功' }
      }
    ]
  }
});
```

### 2. 按钮交互

添加交互按钮：

```typescript
{
  tag: 'action',
  actions: [
    {
      tag: 'button',
      text: { tag: 'plain_text', content: '查看详情' },
      value: { action: 'view_detail' }
    }
  ]
}
```

### 3. 群聊管理

获取群信息：

```typescript
const chatInfo = await feishuAdapter.getChatInfo(chatId);
console.log('群名称:', chatInfo.name);
console.log('成员数:', chatInfo.member_count);
```

---

## 常见问题

### Q1: WebSocket 连接失败

**症状**：
```
飞书 WebSocket 错误: Connection refused
```

**解决方案**：
1. 检查 App ID 和 App Secret
2. 确认应用已发布
3. 检查网络连接
4. 查看防火墙设置

### Q2: 收不到消息

**可能原因**：
- 未订阅 `im.message.receive_v1` 事件
- 应用未添加到群聊
- 权限未审批

**解决方案**：
```bash
# 1. 检查事件订阅
飞书开放平台 → 事件订阅 → 确认已订阅

# 2. 检查权限
飞书开放平台 → 权限管理 → 确认已审批

# 3. 重新添加机器人到群聊
```

### Q3: Token 过期

**症状**：
```
HTTP 401: tenant_access_token expired
```

**解决方案**：
项目自动刷新 Token，无需手动处理。如果持续失败，检查 App Secret 是否正确。

### Q4: 消息发送失败

**症状**：
```
飞书消息发送失败: code 99991400, msg: Invalid parameter
```

**解决方案**：
1. 检查 `chat_id` 是否正确
2. 确认消息格式符合飞书规范
3. 查看[飞书开放平台文档](https://open.feishu.cn/document)

---

## 消息流程详解

```
用户在飞书群聊发送消息
  ↓
飞书服务器
  ↓
WebSocket 推送事件
  ↓
FeishuAdapter.handleWebSocketEvent()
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
FeishuAdapter.sendMessage()
  ↓
飞书 HTTP API
  ↓
飞书服务器
  ↓
用户在群聊收到回复
```

---

## 性能优化

### 1. 消息队列

使用队列缓冲 WebSocket 消息：

```typescript
private messageQueue: UnifiedMessage[] = [];

ws.on('message', (data) => {
  const message = parse(data);
  this.messageQueue.push(message);
});
```

### 2. 连接池

复用 HTTP 连接：

```typescript
const agent = new https.Agent({
  keepAlive: true,
  maxSockets: 10
});
```

### 3. 批量发送

合并多条消息（如果适用）：

```typescript
// 避免频繁发送
const buffer = [];
setInterval(() => {
  if (buffer.length > 0) {
    sendBatch(buffer);
    buffer.length = 0;
  }
}, 1000);
```

---

## 监控和日志

### 查看 WebSocket 状态

```bash
curl http://localhost:3000/status/feishu

# 输出
{
  "platform": "feishu",
  "connected": true,
  "uptime": 3600,
  "messagesReceived": 42,
  "messagesSent": 38
}
```

### 日志级别

设置环境变量：

```bash
LOG_LEVEL=debug npm start
```

级别：
- `error` - 仅错误
- `warn` - 警告和错误
- `info` - 常规信息（默认）
- `debug` - 调试信息

---

## 生产部署

### Docker Compose

创建 `docker-compose.yml`：

```yaml
version: '3.8'

services:
  feishu-bridge:
    build: .
    container_name: feishu-bridge
    restart: always
    environment:
      - FEISHU_APP_ID=${FEISHU_APP_ID}
      - FEISHU_APP_SECRET=${FEISHU_APP_SECRET}
      - WORKING_DIR=/app/workspace
    volumes:
      - ./workspace:/app/workspace
      - ./logs:/app/logs
    networks:
      - bridge-network

networks:
  bridge-network:
    driver: bridge
```

启动：

```bash
docker-compose up -d
```

### Kubernetes

创建 `deployment.yaml`：

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: feishu-bridge
spec:
  replicas: 2
  selector:
    matchLabels:
      app: feishu-bridge
  template:
    metadata:
      labels:
        app: feishu-bridge
    spec:
      containers:
      - name: feishu-bridge
        image: im-agent-bridge:latest
        env:
        - name: FEISHU_APP_ID
          valueFrom:
            secretKeyRef:
              name: feishu-secret
              key: app-id
        - name: FEISHU_APP_SECRET
          valueFrom:
            secretKeyRef:
              name: feishu-secret
              key: app-secret
```

---

## 安全建议

1. **保护凭证**
   - 使用 Kubernetes Secrets
   - 启用 Secret Manager
   - 不要硬编码凭证

2. **网络隔离**
   - 使用 VPC
   - 配置安全组
   - 启用 WAF

3. **审计日志**
   - 记录所有消息
   - 定期审查日志
   - 设置告警规则

---

## 飞书 vs 微信对比

| 特性 | 飞书 | 微信 |
|------|------|------|
| **连接方式** | WebSocket | HTTP 长轮询 |
| **实时性** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ |
| **可靠性** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐⭐ |
| **消息格式** | 标准 JSON | 自定义格式 |
| **富文本** | ✅ 支持卡片 | ❌ 仅文本 |
| **群聊管理** | ✅ 完善 | ⚠️  有限 |
| **开发者体验** | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ |

---

## 下一步

- ✅ 飞书接入完成
- ✅ [微信接入指南](./wechat-guide.md)
- ⏳ [同时使用微信和飞书](./multi-platform.md)
- ⏳ [自定义消息处理](./custom-handler.md)

---

## 参考资料

- [飞书开放平台文档](https://open.feishu.cn/document)
- [消息与群组 API](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/im-v1/message/overview)
- [WebSocket 模式](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/event-subscription-guide/overview)

---

*最后更新: 2025-04-08*
