// ============================================================================
// Claude Code Agent
// ============================================================================

import { query, type Options } from '@anthropic-ai/claude-agent-sdk';
import type { Agent, UnifiedMessage, Session, AgentResponse } from '../types.js';

function toSdkPermissionMode(session: Session): Options['permissionMode'] {
  switch (session.permissionMode) {
    case 'acceptEdits':
      return 'acceptEdits';
    case 'plan':
      return 'plan';
    case 'auto':
      return 'bypassPermissions';
    case 'default':
    default:
      return 'default';
  }
}

/**
 * Claude Code Agent
 * 使用 Anthropic Claude Agent SDK
 */
export class ClaudeCodeAgent implements Agent {
  readonly name = 'claude-code';

  /**
   * 处理消息
   */
  async process(message: UnifiedMessage, session: Session): Promise<AgentResponse> {
    const textParts: string[] = [];
    let sessionId: string = '';
    let error: string | undefined;

    try {
      console.log(`🤖 Claude 处理消息: ${message.text?.slice(0, 50)}...`);

      // 构建 SDK 选项
      const options: Options = {
        cwd: session.workingDirectory,
        model: session.model,
        permissionMode: toSdkPermissionMode(session),
        allowDangerouslySkipPermissions: session.permissionMode === 'auto',
        resume: session.sdkSessionId,
      };

      // 调用 Claude
      const result = query({
        prompt: message.text || '你好',
        options,
      });

      for await (const msg of result) {
        // 提取 session_id
        if ('session_id' in msg) {
          sessionId = (msg as any).session_id;
        }

        // 处理不同类型的消息
        switch (msg.type) {
          case 'assistant': {
            const content = (msg as any).message?.content;
            if (Array.isArray(content)) {
              for (const block of content) {
                if (block.type === 'text' && block.text) {
                  textParts.push(block.text);
                }
              }
            }
            break;
          }

          case 'result': {
            const resultMsg = msg as any;
            if (resultMsg.subtype === 'success' && resultMsg.result) {
              // 避免重复
              const combined = textParts.join('');
              if (!combined.includes(resultMsg.result)) {
                textParts.push(resultMsg.result);
              }
            } else if (resultMsg.errors?.length > 0) {
              error = resultMsg.errors.join('; ');
            }
            break;
          }
        }
      }

      const fullText = textParts.join('\n').trim();

      // 更新会话历史
      session.chatHistory.push(
        {
          role: 'user',
          content: message.text || '',
          timestamp: message.timestamp,
        },
        {
          role: 'assistant',
          content: fullText,
          timestamp: Date.now(),
        },
      );

      // 限制历史长度
      if (session.chatHistory.length > 20) {
        session.chatHistory = session.chatHistory.slice(-20);
      }

      return {
        text: fullText || '(无响应)',
        success: !error,
        sessionId: sessionId,
        error: error,
      };
    } catch (err: any) {
      console.error('Claude 处理失败:', err);

      const partialText = textParts.join('\n').trim();
      if (partialText) {
        return {
          text: partialText,
          success: false,
          sessionId: sessionId || undefined,
          error: err.message,
        };
      }

      return {
        text: `⚠️ Claude 处理出错: ${err.message || '未知错误'}`,
        success: false,
        error: err.message,
      };
    }
  }
}
