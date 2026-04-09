# 快速开始指南

## 🚀 5 分钟快速接入

### 选择你的平台

- **[微信接入](./wechat-guide.md)** - 适合个人用户和小团队
- **[飞书接入](./feishu-guide.md)** - 适合企业用户

### 或者同时接入两个平台！

---

## 📦 安装

```bash
# 克隆项目
git clone https://github.com/your-username/im-agent-bridge
cd im-agent-bridge

# 安装依赖
npm install

# 构建
npm run build
```

---

## ⚙️ 快速配置

### 1. 创建配置文件

```bash
cp .env.example .env
```

### 2. 编辑 `.env`

```bash
# 微信（可选）
WECHAT_TOKEN=your_wechat_token

# 飞书（可选）
FEISHU_APP_ID=cli_xxxxx
FEISHU_APP_SECRET=your_secret

# 工作目录
WORKING_DIR=/path/to/project
```

### 3. 启动

```bash
npm start
```

就这么简单！🎉

---

## 🎯 使用示例

### 微信对话

```
你: 你好
Bot: 你好！我是 Claude，有什么可以帮助你的吗？

你: 帮我写一个 React 组件
Bot: 好的，我来为你创建一个 React 组件...
[组件代码]
```

### 飞书群聊

```
@IM Agent Bridge 分析一下这个文件
Bot: @用户名 正在分析文件...
[分析结果]
```

---

## 📚 完整文档

- [微信接入指南](./wechat-guide.md) - 详细的微信配置步骤
- [飞书接入指南](./feishu-guide.md) - 详细的飞书配置步骤
- [架构设计](../README.md#架构) - 系统架构说明
- [API 文档](./api.md) - 开发者 API

---

## 🆘 需要帮助？

- [常见问题](./faq.md)
- [故障排查](./troubleshooting.md)
- [GitHub Issues](https://github.com/your-username/im-agent-bridge/issues)

---

*现在就开始你的 AI Agent 之旅！* 🚀
