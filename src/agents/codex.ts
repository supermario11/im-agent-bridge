import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { Agent, UnifiedMessage, Session, AgentResponse } from '../types.js';

type CodexJsonEvent = {
  type: string;
  thread_id?: string;
  item?: {
    type?: string;
    text?: string;
  };
};

type SandboxMode = 'read-only' | 'workspace-write';

function getSandboxMode(session: Session): SandboxMode {
  switch (session.permissionMode) {
    case 'acceptEdits':
    case 'auto':
      return 'workspace-write';
    case 'plan':
    case 'default':
    default:
      return 'read-only';
  }
}

function buildPrompt(message: UnifiedMessage, session: Session): string {
  const instructionLines = [
    'You are responding inside an IM chat bridge.',
    'Reply in plain text suitable for WeChat.',
    'Keep answers concise unless the user asks for more detail.',
  ];

  if (session.permissionMode === 'plan') {
    instructionLines.push('Do not modify files. Focus on planning, analysis, and explanation.');
  }

  return `${instructionLines.join('\n')}\n\nUser message:\n${message.text || '你好'}`;
}

function extractError(stderr: string, events: CodexJsonEvent[]): string {
  const trimmed = stderr.trim();
  if (trimmed) return trimmed;

  let agentMessage: CodexJsonEvent | undefined;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
      agentMessage = event;
      break;
    }
  }
  if (agentMessage?.item?.text) return agentMessage.item.text;

  return 'Codex CLI exited unexpectedly';
}

export class CodexAgent implements Agent {
  readonly name = 'codex';

  async process(message: UnifiedMessage, session: Session): Promise<AgentResponse> {
    const prompt = buildPrompt(message, session);
    const outputFile = path.join(
      os.tmpdir(),
      `im-agent-bridge-codex-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.txt`,
    );

    const args: string[] = [
      'exec',
      '--json',
      '-C',
      session.workingDirectory,
      '--skip-git-repo-check',
      '--sandbox',
      getSandboxMode(session),
      '-o',
      outputFile,
    ];

    if (session.model) {
      args.push('-m', session.model);
    }

    if (session.sdkSessionId) {
      args.push('resume', session.sdkSessionId, prompt);
    } else {
      args.push(prompt);
    }

    console.log(`🤖 Codex 处理消息: ${message.text?.slice(0, 50)}...`);
    console.log(`🧵 Codex 会话: ${session.sdkSessionId ? `resume ${session.sdkSessionId}` : 'new session'}`);

    return await new Promise<AgentResponse>((resolve) => {
      const child = spawn('codex', args, {
        cwd: session.workingDirectory,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      const events: CodexJsonEvent[] = [];
      let threadId = session.sdkSessionId || '';

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
      });

      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });

      child.on('close', (code) => {
        try {
          for (const line of stdout.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('{')) continue;
            try {
              const event = JSON.parse(trimmed) as CodexJsonEvent;
              events.push(event);
              if (event.type === 'thread.started' && event.thread_id) {
                threadId = String(event.thread_id);
              }
            } catch {}
          }

          const responseText = fs.existsSync(outputFile)
            ? fs.readFileSync(outputFile, 'utf-8').trim()
            : '';

          try {
            fs.unlinkSync(outputFile);
          } catch {}

          if (code === 0) {
            console.log(`✅ Codex 返回成功 (${responseText.length} chars)`);
            session.chatHistory.push(
              {
                role: 'user',
                content: message.text || '',
                timestamp: message.timestamp,
              },
              {
                role: 'assistant',
                content: responseText || '(无响应)',
                timestamp: Date.now(),
              },
            );

            if (session.chatHistory.length > 20) {
              session.chatHistory = session.chatHistory.slice(-20);
            }

            resolve({
              text: responseText || '(无响应)',
              success: true,
              sessionId: threadId || undefined,
            });
            return;
          }

          resolve({
            text: responseText || `⚠️ Codex 处理出错: ${extractError(stderr, events)}`,
            success: false,
            sessionId: threadId || undefined,
            error: extractError(stderr, events),
          });
        } catch (error: any) {
          console.error('Codex 结果解析失败:', error);
          resolve({
            text: `⚠️ Codex 处理出错: ${error.message || '未知错误'}`,
            success: false,
            sessionId: threadId || undefined,
            error: error.message,
          });
        }
      });

      child.on('error', (error) => {
        console.error('Codex 启动失败:', error);
        try {
          fs.unlinkSync(outputFile);
        } catch {}

        resolve({
          text: `⚠️ Codex 启动失败: ${error.message}`,
          success: false,
          sessionId: threadId || undefined,
          error: error.message,
        });
      });
    });
  }
}
