// ============================================================================
// 核心类型定义 - 通用 IM Agent 桥接系统
// ============================================================================

/**
 * 支持的 IM 平台
 */
export type Platform = 'wechat' | 'feishu' | 'dingtalk';

/**
 * 消息类型
 */
export type MessageType = 'text' | 'image' | 'file' | 'audio' | 'video';

/**
 * 统一消息格式
 * 所有平台的消息都会转换为这个格式
 */
export interface UnifiedMessage {
  /** 消息 ID */
  id: string;

  /** 来源平台 */
  platform: Platform;

  /** 发送者 ID */
  userId: string;

  /** 会话 ID (个人聊天或群聊) */
  chatId: string;

  /** 消息类型 */
  type: MessageType;

  /** 文本内容 */
  text?: string;

  /** 媒体 URL (图片、文件等) */
  mediaUrl?: string;

  /** 媒体 ID */
  mediaId?: string;

  /** 时间戳 */
  timestamp: number;

  /** 上下文令牌 (用于回复) */
  contextToken?: string;

  /** 原始消息数据 */
  raw: any;
}

/**
 * 认证结果
 */
export interface AuthResult {
  /** 是否成功 */
  success: boolean;

  /** 认证令牌 */
  token?: string;

  /** 用户信息 */
  userInfo?: {
    id: string;
    name: string;
    avatar?: string;
  };

  /** 错误信息 */
  error?: string;
}

/**
 * 发送结果
 */
export interface SendResult {
  /** 是否成功 */
  success: boolean;

  /** 消息 ID */
  messageId?: string;

  /** 错误信息 */
  error?: string;
}

/**
 * 媒体类型
 */
export type MediaType = 'image' | 'file' | 'audio' | 'video';

/**
 * IM 适配器接口
 * 每个平台实现这个接口
 */
export interface IMAdapter {
  /**
   * 平台名称
   */
  readonly platform: Platform;

  /**
   * 认证 (扫码登录或 App 凭证)
   */
  authenticate(): Promise<AuthResult>;

  /**
   * 接收消息 (长轮询或 WebSocket)
   * 返回异步生成器，持续产生新消息
   */
  receiveMessages(): AsyncGenerator<UnifiedMessage, void, unknown>;

  /**
   * 发送消息
   */
  sendMessage(message: UnifiedMessage): Promise<SendResult>;

  /**
   * 上传媒体
   */
  uploadMedia(file: Buffer, type: MediaType): Promise<string>;

  /**
   * 下载媒体
   */
  downloadMedia(mediaId: string): Promise<Buffer>;

  /**
   * 停止适配器
   */
  stop(): void;
}

/**
 * Agent 接口
 */
export interface Agent {
  /**
   * Agent 名称
   */
  readonly name: string;

  /**
   * 处理消息
   */
  process(message: UnifiedMessage, session: Session): Promise<AgentResponse>;

  /**
   * 停止 Agent
   */
  stop?(): void;
}

/**
 * 会话状态
 */
export type SessionState = 'idle' | 'processing' | 'waiting_permission';

/**
 * 会话
 */
export interface Session {
  /** 会话 ID */
  id: string;

  /** 平台 */
  platform: Platform;

  /** 用户 ID */
  userId: string;

  /** 当前状态 */
  state: SessionState;

  /** 工作目录 */
  workingDirectory: string;

  /** 模型 */
  model?: string;

  /** Agent SDK 会话 ID */
  sdkSessionId?: string;

  /** 聊天历史 */
  chatHistory: Array<{
    role: 'user' | 'assistant';
    content: string;
    timestamp: number;
  }>;

  /** 权限模式 */
  permissionMode?: 'default' | 'acceptEdits' | 'plan' | 'auto';

  /** 自定义数据 */
  metadata: Record<string, any>;

  /** 创建时间 */
  createdAt: number;

  /** 最后活跃时间 */
  lastActiveAt: number;
}

/**
 * Agent 响应
 */
export interface AgentResponse {
  /** 响应文本 */
  text: string;

  /** 是否成功 */
  success: boolean;

  /** 会话 ID */
  sessionId?: string;

  /** 错误信息 */
  error?: string;
}

/**
 * 权限请求
 */
export interface PermissionRequest {
  /** 工具名称 */
  toolName: string;

  /** 工具输入 */
  toolInput: string;

  /** 创建时间 */
  createdAt: number;
}

/**
 * 路由器配置
 */
export interface RouterConfig {
  /** 工作目录 */
  workingDirectory?: string;

  /** 系统提示词 */
  systemPrompt?: string;

  /** 权限模式 */
  permissionMode?: 'default' | 'acceptEdits' | 'plan' | 'auto';

  /** 模型 */
  model?: string;
}

/**
 * 消息路由器回调
 */
export interface RouterCallbacks {
  /** 消息处理前 */
  onBeforeProcess?: (message: UnifiedMessage) => Promise<void>;

  /** 消息处理后 */
  onAfterProcess?: (message: UnifiedMessage, response: AgentResponse) => Promise<void>;

  /** 错误处理 */
  onError?: (error: Error, message: UnifiedMessage) => Promise<void>;

  /** 权限请求 */
  onPermissionRequest?: (request: PermissionRequest) => Promise<boolean>;
}

/**
 * 平台配置
 */
export interface PlatformConfig {
  /** 微信配置 */
  wechat?: {
    baseUrl?: string;
  };

  /** 飞书配置 */
  feishu?: {
    appId: string;
    appSecret: string;
  };

  /** 钉钉配置 */
  dingtalk?: {
    appKey: string;
    appSecret: string;
  };
}
