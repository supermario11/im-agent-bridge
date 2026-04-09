// ============================================================================
// 微信适配器
// ============================================================================

import type {
  IMAdapter,
  UnifiedMessage,
  AuthResult,
  SendResult,
  MediaType,
  Platform,
} from '../types.js';
import { startQrLogin, waitForQrScan } from './wechat-login.js';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 微信 API 响应
 */
interface WeChatGetUpdatesResp {
  ret: number;
  retmsg?: string;
  get_updates_buf?: string;
  msgs?: Array<{
    message_id?: number;
    message_type?: number;
    from_user_id?: string;
    context_token?: string;
    item_list?: Array<{
      type?: string;
      text?: string;
      image_url?: string;
      cdn_url?: string;
    }>;
  }>;
}

/**
 * 微信适配器
 */
export class WeChatAdapter implements IMAdapter {
  readonly platform: Platform = 'wechat';

  private token: string = '';
  private baseUrl: string;
  private accountId: string = '';
  private uin: string = '';
  private syncBuf: string = '';
  private running: boolean = false;
  private abortController: AbortController | null = null;
  private syncBufPath: string;

  constructor(baseUrl: string = 'https://ilinkai.weixin.qq.com') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.syncBufPath = path.resolve(process.cwd(), '.im-agent-bridge', 'wechat-sync-buf.json');
    this.syncBuf = this.loadSyncBuf();
  }

  /**
   * 认证 - 扫码登录
   */
  async authenticate(): Promise<AuthResult> {
    try {
      const { qrcodeId, qrcodeUrl, baseUrl } = await startQrLogin(this.baseUrl);
      console.log('请扫描二维码完成微信绑定:');
      console.log(qrcodeUrl);

      const auth = await waitForQrScan(qrcodeId, baseUrl);
      this.setAuth(auth.token!, auth.baseUrl, auth.accountId);

      return {
        success: true,
        token: auth.token,
        userInfo: auth.userInfo,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message || '认证失败',
      };
    }
  }

  /**
   * 设置认证信息（用于测试或手动配置）
   */
  setAuth(token: string, baseUrl?: string, accountId?: string): void {
    this.token = token;
    if (baseUrl) {
      this.baseUrl = baseUrl.replace(/\/+$/, '');
    }
    if (accountId) {
      this.accountId = accountId;
    }
    this.uin = this.generateUin();
    console.log(`✅ 微信认证已设置 (token: ${token.slice(0, 10)}...)`);
  }

  /**
   * 接收消息 - HTTP 长轮询
   */
  async *receiveMessages(): AsyncGenerator<UnifiedMessage, void, unknown> {
    this.running = true;
    this.abortController = new AbortController();

    console.log('🔄 微信长轮询已启动');

    let consecutiveFailures = 0;
    const recentMsgIds = new Set<number>();

    while (this.running) {
      try {
        // 长轮询获取消息
        const resp = await this.getUpdates(this.syncBuf || undefined);

        // 会话过期
        if (resp.ret === -14) {
          console.warn('⚠️  微信会话已过期，请重新扫码');
          await this.sleep(60000);  // 暂停 1 分钟
          consecutiveFailures = 0;
          continue;
        }

        // 保存 sync buffer
        if (resp.get_updates_buf) {
          this.syncBuf = resp.get_updates_buf;
          this.saveSyncBuf(this.syncBuf);
        }

        // 处理消息（带去重）
        const messages = resp.msgs || [];
        for (const msg of messages) {
          // 去重
          if (msg.message_id && recentMsgIds.has(msg.message_id)) {
            continue;
          }

          if (msg.message_id) {
            recentMsgIds.add(msg.message_id);

            // 限制 Set 大小
            if (recentMsgIds.size > 1000) {
              const iter = recentMsgIds.values();
              for (let i = 0; i < 500; i++) {
                const { value } = iter.next();
                if (value !== undefined) recentMsgIds.delete(value);
              }
            }
          }

          // 转换为统一格式
          const unifiedMsg = this.toUnifiedMessage(msg);
          if (unifiedMsg) {
            yield unifiedMsg;
          }
        }

        consecutiveFailures = 0;
      } catch (error: any) {
        if (this.abortController?.signal.aborted) {
          break;
        }

        consecutiveFailures++;
        console.error('微信长轮询错误:', error.message);

        // 指数退避
        const backoff = consecutiveFailures >= 3 ? 30000 : 3000;
        console.log(`🔄 ${backoff / 1000}秒后重试...`);
        await this.sleep(backoff);
      }
    }

    console.log('⏹️  微信长轮询已停止');
  }

  /**
   * 发送消息
   */
  async sendMessage(message: UnifiedMessage): Promise<SendResult> {
    try {
      if (!this.accountId) {
        throw new Error('缺少 WECHAT_ACCOUNT_ID，无法按微信 Bot 协议发送消息');
      }

      const req = {
        msg: {
          from_user_id: this.accountId,
          to_user_id: message.userId,
          client_id: `im-bridge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          message_type: 2,
          message_state: 2,
          context_token: message.contextToken || '',
          item_list: [
            {
              type: 1,
              text_item: {
                text: message.text || '',
              },
            },
          ],
        },
      };

      const resp = await this.request<{ ret?: number }>('ilink/bot/sendmessage', req);
      if (resp.ret === -2) {
        throw new Error('微信发送被限流，请稍后重试');
      }

      return {
        success: true,
        messageId: message.id,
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
    // TODO: 实现媒体上传
    throw new Error('微信媒体上传未实现');
  }

  /**
   * 下载媒体
   */
  async downloadMedia(mediaId: string): Promise<Buffer> {
    // TODO: 实现媒体下载
    throw new Error('微信媒体下载未实现');
  }

  /**
   * 停止适配器
   */
  stop(): void {
    this.running = false;
    if (this.abortController) {
      this.abortController.abort();
    }
  }

  // =========================================================================
  // 私有方法
  // =========================================================================

  /**
   * 生成随机 UIN
   */
  private generateUin(): string {
    const buf = new Uint8Array(4);
    crypto.getRandomValues(buf);
    return Buffer.from(buf).toString('base64');
  }

  /**
   * HTTP 请求
   */
  private async request<T = any>(
    path: string,
    body: any,
    timeoutMs: number = 15000,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${this.baseUrl}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.token}`,
          'AuthorizationType': 'ilink_bot_token',
          'X-WECHAT-UIN': this.uin,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text}`);
      }

      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * 获取更新 (长轮询)
   */
  private async getUpdates(buf?: string): Promise<WeChatGetUpdatesResp> {
    return this.request<WeChatGetUpdatesResp>(
      'ilink/bot/getupdates',
      buf ? { get_updates_buf: buf } : {},
      35000,  // 35秒超时
    );
  }

  /**
   * 转换为统一消息格式
   */
  private toUnifiedMessage(msg: any): UnifiedMessage | null {
    // 只处理用户消息
    if (msg.message_type !== 1) return null;  // 1 = USER
    if (!msg.from_user_id || !msg.item_list) return null;

    // 提取文本
    const text = msg.item_list
      .map((item: any) => {
        if (typeof item?.text === 'string') return item.text;
        if (typeof item?.text_item?.text === 'string') return item.text_item.text;
        return '';
      })
      .filter(Boolean)
      .join('\n');

    if (!text) return null;

    return {
      id: String(msg.message_id || Date.now()),
      platform: 'wechat',
      userId: msg.from_user_id,
      chatId: msg.from_user_id,  // 简化：使用 userId 作为 chatId
      type: 'text',
      text: text,
      timestamp: Date.now(),
      contextToken: msg.context_token,
      raw: msg,
    };
  }

  /**
   * 延迟
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      this.abortController?.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
    });
  }

  private loadSyncBuf(): string {
    try {
      const raw = fs.readFileSync(this.syncBufPath, 'utf-8');
      const parsed = JSON.parse(raw) as { syncBuf?: string };
      return parsed.syncBuf || '';
    } catch {
      return '';
    }
  }

  private saveSyncBuf(syncBuf: string): void {
    fs.mkdirSync(path.dirname(this.syncBufPath), { recursive: true });
    fs.writeFileSync(this.syncBufPath, JSON.stringify({ syncBuf }) + '\n', 'utf-8');
  }
}
