import { config } from '../config/index.js';
import { logger } from './logger.js';

export interface Alert {
  level: 'info' | 'warning' | 'error';
  title: string;
  message: string;
  data?: Record<string, unknown>;
}

class Alerter {
  private botToken: string | undefined;
  private chatId: string | undefined;

  constructor() {
    this.botToken = config.monitoring.telegram.botToken;
    this.chatId = config.monitoring.telegram.chatId;
  }

  async sendAlert(alert: Alert): Promise<void> {
    // Always log
    const logMethod = alert.level === 'error' ? 'error' : alert.level === 'warning' ? 'warn' : 'info';
    logger[logMethod]({ alert }, `Alert: ${alert.title}`);

    // Send to Telegram if configured
    if (this.botToken && this.chatId) {
      await this.sendTelegram(alert);
    }
  }

  private async sendTelegram(alert: Alert): Promise<void> {
    const emoji: Record<Alert['level'], string> = {
      info: 'ℹ️',
      warning: '⚠️',
      error: '🚨',
    };

    const text = `
${emoji[alert.level]} *${this.escapeMarkdown(alert.title)}*

${this.escapeMarkdown(alert.message)}

${alert.data ? '```json\n' + JSON.stringify(alert.data, null, 2) + '\n```' : ''}

_${new Date().toISOString()}_
    `.trim();

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${this.botToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: this.chatId,
            text,
            parse_mode: 'Markdown',
          }),
        }
      );

      if (!response.ok) {
        logger.error({ status: response.status }, 'Failed to send Telegram alert');
      }
    } catch (error) {
      logger.error({ error }, 'Error sending Telegram alert');
    }
  }

  private escapeMarkdown(text: string): string {
    return text.replace(/[_*[\]()~`>#+=|{}.!-]/g, '\\$&');
  }
}

export const alerter = new Alerter();
