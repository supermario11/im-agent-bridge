// ============================================================================
// 飞书适配器
// ============================================================================

import WebSocket from 'ws';
import type {
  IMAdapter,
  UnifiedMessage,
  AuthResult,
  SendResult,
  MediaType,
  Platform,
} from '../types.js';

/**
 * 飞书配置
 */
export interface FeishuConfig {
  appId: string;
  appSecret: string;
}

/**
 * 飞书适配器
 * 使用 WebSocket 接收消息
 */
export class FeishuAdapter implements IMAdapter {
  readonly platform: Platform = 'feishu';

  private config: FeishuConfig;
  private tenantAccessToken: string = '';
  private ws: WebSocket | null = null;
  private running: boolean = false;
  private messageQueue: UnifiedMessage[] = [];

  constructor(config: FeishuConfig) {
    this.config = config;
  }

  /**
   * 认证 - 获取 tenant_access_token
   */
  async authenticate(): Promise<AuthResult> {
    try {
      const response = await fetch(
        'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            app_id: this.config.appId,
            app_secret: this.config.appSecret,
          }),
        },
      );

      const data: any = await response.json();

      if (data.code !== 0) {
        return {
          success: false,
          error: data.msg || '获取 token 失败',
        };
      }

      this.tenantAccessToken = data.tenant_access_token;

      // 建立 WebSocket 连接
      await this.connectWebSocket();

      console.log('✅ 飞书认证成功');

      return {
        success: true,
        token: this.tenantAccessToken,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || '认证失败',
      };
    }
  }

  /**
   * 接收消息 - WebSocket
   */
  async *receiveMessages(): AsyncGenerator<UnifiedMessage, void, unknown> {
    this.running = true;

    console.log('🔄 飞书 WebSocket 监听已启动');

    while (this.running) {
      if (this.messageQueue.length > 0) {
        // 从队列中取出消息
        const message = this.messageQueue.shift();
        if (message) {
          yield message;
        }
      } else {
        // 队列为空，等待 100ms
        await this.sleep(100);
      }
    }

    console.log('⏹️  飞书 WebSocket 监听已停止');
  }

  /**
   * 发送消息
   */
  async sendMessage(message: UnifiedMessage): Promise<SendResult> {
    try {
      const url = new URL('https://open.feishu.cn/open-apis/im/v1/messages');
      url.searchParams.set('receive_id_type', 'chat_id');

      const response = await fetch(
        url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.tenantAccessToken}`,
          },
          body: JSON.stringify({
            receive_id: message.chatId,
            msg_type: 'text',
            content: JSON.stringify({
              text: message.text || '',
            }),
          }),
        },
      );

      const data: any = await response.json();

      if (data.code !== 0) {
        return {
          success: false,
          error: data.msg || '发送失败',
        };
      }

      return {
        success: true,
        messageId: data.data?.message_id,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || '发送失败',
      };
    }
  }

  /**
   * 上传媒体
   */
  async uploadMedia(file: Buffer, type: MediaType): Promise<string> {
    // TODO: 实现飞书媒体上传
    throw new Error('飞书媒体上传未实现');
  }

  /**
   * 下载媒体
   */
  async downloadMedia(mediaId: string): Promise<Buffer> {
    // TODO: 实现飞书媒体下载
    throw new Error('飞书媒体下载未实现');
  }

  /**
   * 停止适配器
   */
  stop(): void {
    this.running = false;

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  // =========================================================================
  // 私有方法
  // =========================================================================

  /**
   * 建立 WebSocket 连接
   */
  private async connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket('wss://open.feishu.cn/connect', {
        headers: {
          'Authorization': `Bearer ${this.tenantAccessToken}`,
        },
      });

      this.ws.on('open', () => {
        console.log('✅ 飞书 WebSocket 连接成功');
        resolve();
      });

      this.ws.on('error', (error) => {
        console.error('飞书 WebSocket 错误:', error);
        reject(error);
      });

      this.ws.on('close', () => {
        console.log('⏹️  飞书 WebSocket 连接关闭');

        // 如果还在运行，尝试重连
        if (this.running) {
          console.log('🔄 5秒后重新连接...');
          setTimeout(() => {
            this.connectWebSocket().catch(console.error);
          }, 5000);
        }
      });

      this.ws.on('message', (data) => {
        try {
          const event = JSON.parse(data.toString());
          this.handleWebSocketEvent(event);
        } catch (error) {
          console.error('解析飞书消息失败:', error);
        }
      });

      this.ws.on('ping', () => {
        this.ws?.pong();  // 响应心跳
      });
    });
  }

  /**
   * 处理 WebSocket 事件
   */
  private handleWebSocketEvent(event: any): void {
    if (event.type === 'message') {
      const unifiedMsg = this.toUnifiedMessage(event);
      if (unifiedMsg) {
        this.messageQueue.push(unifiedMsg);
      }
    }
  }

  /**
   * 转换为统一消息格式
   */
  private toUnifiedMessage(event: any): UnifiedMessage | null {
    try {
      const message = event.message;
      if (!message) return null;

      // 解析消息内容
      const content = JSON.parse(message.content || '{}');
      const text = content.text;

      if (!text) return null;

      return {
        id: message.message_id,
        platform: 'feishu',
        userId: event.sender?.sender_id?.user_id || '',
        chatId: message.chat_id,
        type: 'text',
        text: text,
        timestamp: parseInt(message.create_time) || Date.now(),
        raw: event,
      };
    } catch (error) {
      console.error('转换飞书消息失败:', error);
      return null;
    }
  }

  /**
   * 延迟
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
