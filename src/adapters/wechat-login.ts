import type { AuthResult } from '../types.js';

const DEFAULT_BASE_URL = 'https://ilinkai.weixin.qq.com';
const QR_CODE_PATH = '/ilink/bot/get_bot_qrcode?bot_type=3';
const QR_STATUS_PATH = '/ilink/bot/get_qrcode_status';
const POLL_INTERVAL_MS = 3_000;

interface QrCodeResponse {
  ret: number;
  qrcode?: string;
  qrcode_img_content?: string;
}

interface QrStatusResponse {
  ret: number;
  status?: string;
  retmsg?: string;
  bot_token?: string;
  ilink_bot_id?: string;
  baseurl?: string;
  ilink_user_id?: string;
}

export interface WeChatQrLoginResult extends AuthResult {
  token: string;
  accountId: string;
  baseUrl: string;
  userInfo: {
    id: string;
    name: string;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeBaseUrl(baseUrl?: string): string {
  return (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

export async function startQrLogin(
  baseUrl?: string,
): Promise<{ qrcodeUrl: string; qrcodeId: string; baseUrl: string }> {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const res = await fetch(`${normalizedBaseUrl}${QR_CODE_PATH}`);

  if (!res.ok) {
    throw new Error(`获取二维码失败: HTTP ${res.status}`);
  }

  const data = (await res.json()) as QrCodeResponse;
  if (data.ret !== 0 || !data.qrcode || !data.qrcode_img_content) {
    throw new Error(`获取二维码失败 (ret=${data.ret})`);
  }

  return {
    qrcodeUrl: data.qrcode_img_content,
    qrcodeId: data.qrcode,
    baseUrl: normalizedBaseUrl,
  };
}

export async function waitForQrScan(
  qrcodeId: string,
  baseUrl?: string,
): Promise<WeChatQrLoginResult> {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);

  while (true) {
    const url = `${normalizedBaseUrl}${QR_STATUS_PATH}?qrcode=${encodeURIComponent(qrcodeId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);

    try {
      const res = await fetch(url, { signal: controller.signal });

      if (!res.ok) {
        throw new Error(`检查扫码状态失败: HTTP ${res.status}`);
      }

      const data = (await res.json()) as QrStatusResponse;

      switch (data.status) {
        case 'wait':
        case 'scaned':
          break;
        case 'confirmed':
          if (!data.bot_token || !data.ilink_bot_id || !data.ilink_user_id) {
            throw new Error('扫码成功，但返回数据不完整');
          }
          return {
            success: true,
            token: data.bot_token,
            accountId: data.ilink_bot_id,
            baseUrl: normalizeBaseUrl(data.baseurl || normalizedBaseUrl),
            userInfo: {
              id: data.ilink_user_id,
              name: data.ilink_user_id,
            },
          };
        case 'expired':
          throw new Error('二维码已过期');
        default:
          if (data.retmsg) {
            throw new Error(`二维码登录失败: ${data.retmsg}`);
          }
          break;
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }

    await sleep(POLL_INTERVAL_MS);
  }
}
