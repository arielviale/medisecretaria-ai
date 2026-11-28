import crypto from 'node:crypto';
import { getEnvConfig } from './env.js';
import { phoneDigits } from '../src/utils/dateTime.js';

export function isWhatsAppCloudConfigured(): boolean {
  const env = getEnvConfig();
  return Boolean(env.whatsappAccessToken && env.whatsappPhoneNumberId);
}

/**
 * Verifica la firma X-Hub-Signature-256 de Meta Webhooks en tiempo constante.
 */
export function verifyMetaWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!signatureHeader || !appSecret || !rawBody) {
    return false;
  }

  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  try {
    const expectedBuf = Buffer.from(expected, 'utf-8');
    const providedBuf = Buffer.from(signatureHeader.trim(), 'utf-8');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, providedBuf);
  } catch {
    return false;
  }
}

/**
 * Envía un mensaje de texto a través de WhatsApp Business Cloud API (Meta).
 * Si las credenciales no están configuradas, opera en modo simulador sin fallar.
 */
export async function sendWhatsAppTextMessage(
  toPhone: string,
  text: string
): Promise<{ sent: boolean; simulated: boolean; messageId?: string; error?: string }> {
  const env = getEnvConfig();
  if (!env.whatsappAccessToken || !env.whatsappPhoneNumberId) {
    return { sent: false, simulated: true };
  }

  const toDigits = phoneDigits(toPhone);
  if (!toDigits) {
    return { sent: false, simulated: false, error: 'Teléfono destino inválido' };
  }

  try {
    const endpoint = `https://graph.facebook.com/${env.whatsappApiVersion}/${env.whatsappPhoneNumberId}/messages`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.whatsappAccessToken}`
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: toDigits,
        type: 'text',
        text: { preview_url: false, body: text }
      })
    });

    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      return {
        sent: false,
        simulated: false,
        error: data.error?.message || `HTTP ${response.status}`
      };
    }

    return {
      sent: true,
      simulated: false,
      messageId: data.messages?.[0]?.id
    };
  } catch (err: unknown) {
    return {
      sent: false,
      simulated: false,
      error: err instanceof Error ? err.message : 'Error enviando mensaje por WhatsApp Cloud API'
    };
  }
}

export interface IncomingMetaMessage {
  from: string;
  name: string;
  text: string;
  messageId?: string;
}

/**
 * Extrae mensajes de texto entrantes desde el payload estándar de Meta Webhook.
 */
export function extractIncomingMetaMessages(payload: unknown): IncomingMetaMessage[] {
  const body = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  const results: IncomingMetaMessage[] = [];
  if (!Array.isArray(body?.entry)) return results;

  for (const entry of body.entry) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (!value?.messages) continue;

      const contacts = value.contacts || [];
      for (const msg of value.messages) {
        if (msg.type !== 'text' || !msg.from || !msg.text?.body) continue;
        const contact = contacts.find(c => c.wa_id === msg.from);
        results.push({
          from: msg.from.startsWith('+') ? msg.from : `+${msg.from}`,
          name: contact?.profile?.name || 'Paciente WhatsApp',
          text: msg.text.body,
          messageId: msg.id
        });
      }
    }
  }

  return results;
}
