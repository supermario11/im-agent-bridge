// ============================================================================
// 消息路由器 - 连接 IM 平台和 Agent
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import type {
  IMAdapter,
  Agent,
  UnifiedMessage,
  Session,
  SessionState,
  RouterConfig,
  RouterCallbacks,
  Platform,
  AgentResponse,
} from './types.js';

const PROCESSING_ACK_DELAY_MS = 1500;
const PROCESSING_ACK_TEXT = '正在处理，请稍候...';
const PROCESSING_ACK_COOLDOWN_MS = 30_000;

interface CommandResult {
  handled: boolean;
  text?: string;
}

/**
 * 会话存储接口
 */
interface SessionStore {
  get(sessionId: string): Session | undefined;
  set(sessionId: string, session: Session): void;
  delete(sessionId: string): void;
  has(sessionId: string): boolean;
  count(): number;
}

/**
 * 内存会话存储
 */
class MemorySessionStore implements SessionStore {
  private sessions = new Map<string, Session>();

  get(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  set(sessionId: string, session: Session): void {
    this.sessions.set(sessionId, session);
  }

  delete(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  count(): number {
    return this.sessions.size;
  }
}

/**
 * 文件会话存储
 */
class FileSessionStore implements SessionStore {
  private sessions = new Map<string, Session>();
  private sessionsDir: string;

  constructor(baseDir: string) {
    this.sessionsDir = path.join(baseDir, 'sessions');
    fs.mkdirSync(this.sessionsDir, { recursive: true });
    this.loadSessions();
  }

  get(sessionId: string): Session | undefined {
    return this.sessions.get(sessionId);
  }

  set(sessionId: string, session: Session): void {
    this.sessions.set(sessionId, session);
    this.persistSession(sessionId, session);
  }

  delete(sessionId: string): void {
    this.sessions.delete(sessionId);
    try {
      fs.unlinkSync(this.getSessionPath(sessionId));
    } catch {}
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  count(): number {
    return this.sessions.size;
  }

  private loadSessions(): void {
    let files: string[] = [];
    try {
      files = fs.readdirSync(this.sessionsDir).filter((file) => file.endsWith('.json'));
    } catch {
      return;
    }

    for (const file of files) {
      const filePath = path.join(this.sessionsDir, file);
      try {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const session = this.normalizeSession(JSON.parse(raw) as Session);
        this.sessions.set(session.id, session);
      } catch (error) {
        console.error(`加载会话失败: ${filePath}`, error);
      }
    }
  }

  private normalizeSession(session: Session): Session {
    return {
      ...session,
      state: 'idle',
      chatHistory: Array.isArray(session.chatHistory) ? session.chatHistory : [],
      metadata: session.metadata && typeof session.metadata === 'object' ? session.metadata : {},
      createdAt: typeof session.createdAt === 'number' ? session.createdAt : Date.now(),
      lastActiveAt: typeof session.lastActiveAt === 'number' ? session.lastActiveAt : Date.now(),
    };
  }

  private persistSession(sessionId: string, session: Session): void {
    fs.mkdirSync(this.sessionsDir, { recursive: true });
    fs.writeFileSync(
      this.getSessionPath(sessionId),
      JSON.stringify(session, null, 2) + '\n',
      'utf-8',
    );
  }

  private getSessionPath(sessionId: string): string {
    return path.join(this.sessionsDir, `${encodeURIComponent(sessionId)}.json`);
  }
}

/**
 * 消息路由器
 * 职责：
 * 1. 管理多个 IM 适配器
 * 2. 统一消息格式
 * 3. 路由到 Agent
 * 4. 管理会话状态
 */
export class MessageRouter {
  private adapters = new Map<Platform, IMAdapter>();
  private agent: Agent;
  private config: RouterConfig;
  private callbacks: RouterCallbacks;
  private sessionStore: SessionStore;
  private abortControllers = new Map<string, AbortController>();
  private running = false;

  constructor(
    agent: Agent,
    config: RouterConfig = {},
    callbacks: RouterCallbacks = {},
  ) {
    this.agent = agent;
    this.config = config;
    this.callbacks = callbacks;
    this.sessionStore = this.createSessionStore();
  }

  /**
   * 注册 IM 适配器
   */
  registerAdapter(adapter: IMAdapter): void {
    if (this.adapters.has(adapter.platform)) {
      throw new Error(`Adapter for platform ${adapter.platform} already registered`);
    }
    this.adapters.set(adapter.platform, adapter);
    console.log(`✅ 已注册 ${adapter.platform} 适配器`);
  }

  /**
   * 启动路由器
   */
  async start(): Promise<void> {
    if (this.running) {
      throw new Error('Router is already running');
    }

    if (this.adapters.size === 0) {
      throw new Error('No adapters registered');
    }

    this.running = true;
    console.log(`🚀 消息路由器已启动，监听 ${this.adapters.size} 个平台`);

    // 为每个适配器启动监听
    const promises = Array.from(this.adapters.values()).map((adapter) =>
      this.listenToPlatform(adapter)
    );

    await Promise.all(promises);
  }

  /**
   * 停止路由器
   */
  stop(): void {
    this.running = false;

    // 停止所有适配器
    for (const adapter of this.adapters.values()) {
      adapter.stop();
    }

    // 取消所有进行中的请求
    for (const controller of this.abortControllers.values()) {
      controller.abort();
    }
    this.abortControllers.clear();

    console.log('⏹️  消息路由器已停止');
  }

  /**
   * 监听平台消息
   */
  private async listenToPlatform(adapter: IMAdapter): Promise<void> {
    console.log(`👂 开始监听 ${adapter.platform} 消息...`);

    try {
      for await (const message of adapter.receiveMessages()) {
        if (!this.running) break;

        // 异步处理消息（不阻塞接收循环）
        this.handleMessage(message, adapter).catch((error) => {
          console.error(`处理消息失败 (${adapter.platform}):`, error);
          if (this.callbacks.onError) {
            this.callbacks.onError(error, message).catch(console.error);
          }
        });
      }
    } catch (error) {
      console.error(`${adapter.platform} 监听失败:`, error);
      if (this.running) {
        // 如果路由器还在运行，尝试重启监听
        console.log(`🔄 重新启动 ${adapter.platform} 监听...`);
        setTimeout(() => this.listenToPlatform(adapter), 5000);
      }
    }
  }

  /**
   * 处理消息
   */
  private async handleMessage(
    message: UnifiedMessage,
    adapter: IMAdapter,
  ): Promise<void> {
    // 1. 获取或创建会话
    const session = this.getOrCreateSession(message);

    // 1.1 处理内置命令
    const commandResult = this.handleCommand(message, session);
    if (commandResult.handled) {
      if (commandResult.text) {
        await adapter.sendMessage({
          id: `command_${Date.now()}`,
          platform: message.platform,
          userId: message.userId,
          chatId: message.chatId,
          type: 'text',
          text: commandResult.text,
          timestamp: Date.now(),
          contextToken: message.contextToken,
          raw: {},
        });
      }
      return;
    }

    // 2. 回调：处理前
    if (this.callbacks.onBeforeProcess) {
      await this.callbacks.onBeforeProcess(message);
    }

    // 3. 检查并发控制
    if (session.state === 'processing') {
      // 有正在处理的消息，取消旧的
      const oldController = this.abortControllers.get(session.id);
      if (oldController) {
        console.log(`⏹️  取消旧查询: ${session.id}`);
        oldController.abort();
        this.abortControllers.delete(session.id);
      }
      session.state = 'idle';
    }

    // 4. 更新会话状态
    session.state = 'processing';
    session.lastActiveAt = Date.now();
    this.sessionStore.set(session.id, session);

    // 5. 创建 AbortController
    const abortController = new AbortController();
    this.abortControllers.set(session.id, abortController);

    let processingAckSent = false;
    const lastProcessingAckAt =
      typeof session.metadata.lastProcessingAckAt === 'number'
        ? session.metadata.lastProcessingAckAt
        : 0;
    const shouldSendProcessingAck =
      Date.now() - lastProcessingAckAt >= PROCESSING_ACK_COOLDOWN_MS;

    const processingAckTimer = setTimeout(() => {
      if (!shouldSendProcessingAck) {
        return;
      }

      processingAckSent = true;
      session.metadata.lastProcessingAckAt = Date.now();
      this.sessionStore.set(session.id, session);

      const processingMessage: UnifiedMessage = {
        id: `processing_${Date.now()}`,
        platform: message.platform,
        userId: message.userId,
        chatId: message.chatId,
        type: 'text',
        text: PROCESSING_ACK_TEXT,
        timestamp: Date.now(),
        contextToken: message.contextToken,
        raw: {},
      };

      adapter.sendMessage(processingMessage).catch((error) => {
        console.error('发送处理中提示失败:', error);
      });
    }, PROCESSING_ACK_DELAY_MS);

    try {
      // 6. 调用 Agent 处理
      const response = await this.agent.process(message, session);
      clearTimeout(processingAckTimer);

      // 7. 发送响应
      if (response.text) {
        const responseMessage: UnifiedMessage = {
          id: `response_${Date.now()}`,
          platform: message.platform,
          userId: message.userId,
          chatId: message.chatId,
          type: 'text',
          text: response.text,
          timestamp: Date.now(),
          contextToken: message.contextToken,
          raw: {},
        };

        await adapter.sendMessage(responseMessage);
      }

      // 8. 更新会话
      session.state = 'idle';
      if (response.sessionId) {
        session.sdkSessionId = response.sessionId;
      }
      this.sessionStore.set(session.id, session);

      // 9. 回调：处理后
      if (this.callbacks.onAfterProcess) {
        await this.callbacks.onAfterProcess(message, response);
      }
    } catch (error: any) {
      clearTimeout(processingAckTimer);
      console.error('Agent 处理失败:', error);

      // 发送错误消息
      const errorMessage: UnifiedMessage = {
        id: `error_${Date.now()}`,
        platform: message.platform,
        userId: message.userId,
        chatId: message.chatId,
        type: 'text',
        text: `⚠️ 处理消息时出错: ${error.message || '未知错误'}`,
        timestamp: Date.now(),
        contextToken: message.contextToken,
        raw: {},
      };

      await adapter.sendMessage(errorMessage);

      // 恢复会话状态
      session.state = 'idle';
      this.sessionStore.set(session.id, session);

      // 回调：错误处理
      if (this.callbacks.onError) {
        await this.callbacks.onError(error, message);
      }
    } finally {
      clearTimeout(processingAckTimer);
      if (processingAckSent) {
        console.log(`💬 已发送处理中提示: ${session.id}`);
      }

      // 清理 AbortController
      if (this.abortControllers.get(session.id) === abortController) {
        this.abortControllers.delete(session.id);
      }
    }
  }

  /**
   * 获取或创建会话
   */
  private getOrCreateSession(message: UnifiedMessage): Session {
    const sessionId = `${message.platform}_${message.chatId}`;

    let session = this.sessionStore.get(sessionId);

    if (!session) {
      // 创建新会话
      session = {
        id: sessionId,
        platform: message.platform,
        userId: message.userId,
        state: 'idle',
        workingDirectory: this.config.workingDirectory || process.cwd(),
        model: this.config.model,
        permissionMode: this.config.permissionMode,
        chatHistory: [],
        metadata: {},
        createdAt: Date.now(),
        lastActiveAt: Date.now(),
      };

      this.sessionStore.set(sessionId, session);
      console.log(`✨ 创建新会话: ${sessionId}`);
    }

    return session;
  }

  private handleCommand(message: UnifiedMessage, session: Session): CommandResult {
    const text = message.text?.trim();
    if (!text?.startsWith('/')) {
      return { handled: false };
    }

    const [command, ...args] = text.split(/\s+/);

    switch (command.toLowerCase()) {
      case '/help':
        return {
          handled: true,
          text: [
            '可用命令:',
            '/help - 查看命令帮助',
            '/status - 查看当前会话状态',
            '/clear - 清空当前会话上下文',
            '/cwd - 查看当前工作目录',
            '/cwd <path> - 切换工作目录',
            '/model - 查看当前模型',
            '/model <name> - 切换模型',
            '/permission - 查看当前权限模式',
            '/permission <mode> - 切换权限模式',
          ].join('\n'),
        };

      case '/status':
        return {
          handled: true,
          text: [
            '当前会话状态',
            `state: ${session.state}`,
            `cwd: ${session.workingDirectory}`,
            `session: ${session.sdkSessionId || '(none)'}`,
            `history: ${session.chatHistory.length}`,
            `permission: ${session.permissionMode || 'default'}`,
            `model: ${session.model || '(default)'}`,
          ].join('\n'),
        };

      case '/clear':
        session.state = 'idle';
        session.sdkSessionId = undefined;
        session.chatHistory = [];
        session.lastActiveAt = Date.now();
        this.sessionStore.set(session.id, session);
        return {
          handled: true,
          text: '已清空当前会话上下文。后续消息会从新会话开始。',
        };

      case '/cwd': {
        if (args.length === 0) {
          return {
            handled: true,
            text: `当前工作目录:\n${session.workingDirectory}`,
          };
        }

        const requestedPath = args.join(' ');
        const nextPath = path.resolve(session.workingDirectory, requestedPath);

        if (!fs.existsSync(nextPath)) {
          return {
            handled: true,
            text: `目录不存在:\n${nextPath}`,
          };
        }

        if (!fs.statSync(nextPath).isDirectory()) {
          return {
            handled: true,
            text: `不是目录:\n${nextPath}`,
          };
        }

        session.workingDirectory = nextPath;
        session.lastActiveAt = Date.now();
        this.sessionStore.set(session.id, session);

        return {
          handled: true,
          text: `已切换工作目录:\n${nextPath}`,
        };
      }

      case '/model': {
        if (args.length === 0) {
          return {
            handled: true,
            text: `当前模型: ${session.model || '(default)'}`,
          };
        }

        const nextModel = args.join(' ').trim();
        session.model = nextModel || undefined;
        session.lastActiveAt = Date.now();
        this.sessionStore.set(session.id, session);

        return {
          handled: true,
          text: `已切换模型: ${session.model || '(default)'}`,
        };
      }

      case '/permission': {
        if (args.length === 0) {
          return {
            handled: true,
            text: `当前权限模式: ${session.permissionMode || 'default'}`,
          };
        }

        const nextMode = args[0] as Session['permissionMode'];
        if (
          nextMode !== 'default' &&
          nextMode !== 'acceptEdits' &&
          nextMode !== 'plan' &&
          nextMode !== 'auto'
        ) {
          return {
            handled: true,
            text: '无效权限模式。可用值: default, acceptEdits, plan, auto',
          };
        }

        session.permissionMode = nextMode;
        session.lastActiveAt = Date.now();
        this.sessionStore.set(session.id, session);

        return {
          handled: true,
          text: `已切换权限模式: ${nextMode}`,
        };
      }

      default:
        return {
          handled: true,
          text: '未知命令。发送 /help 查看可用命令。',
        };
    }
  }

  /**
   * 获取会话统计
   */
  getStats(): {
    platforms: number;
    sessions: number;
    activeProcessing: number;
  } {
    return {
      platforms: this.adapters.size,
      sessions: this.sessionStore.count(),
      activeProcessing: this.abortControllers.size,
    };
  }

  private createSessionStore(): SessionStore {
    try {
      return new FileSessionStore(path.resolve(process.cwd(), '.im-agent-bridge'));
    } catch (error) {
      console.error('初始化文件会话存储失败，回退到内存存储:', error);
      return new MemorySessionStore();
    }
  }
}
