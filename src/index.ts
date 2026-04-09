// ============================================================================
// Index - 导出所有公共 API
// ============================================================================

// 核心类
export { MessageRouter } from './router.js';

// 适配器
export { WeChatAdapter } from './adapters/wechat.js';
export { FeishuAdapter } from './adapters/feishu.js';

// Agent
export { ClaudeCodeAgent } from './agents/claude.js';
export { CodexAgent } from './agents/codex.js';

// 类型
export type {
  Platform,
  MessageType,
  UnifiedMessage,
  AuthResult,
  SendResult,
  MediaType,
  IMAdapter,
  Agent,
  SessionState,
  Session,
  AgentResponse,
  PermissionRequest,
  RouterConfig,
  RouterCallbacks,
  PlatformConfig,
} from './types.js';
