import crypto from 'node:crypto';
import { getEnvConfig } from './env.js';
import { phoneDigits } from '../src/utils/dateTime.js';
import type { WhatsAppMessage } from '../src/types/index.js';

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
 * Determina si el último mensaje entrante del paciente está dentro de la ventana de servicio de 24 horas de Meta.
 */
export function isWithin24hWindow(lastInboundIso: string | null, now = new Date()): boolean {
  if (!lastInboundIso) return false;
  const lastMs = new Date(lastInboundIso).getTime();
  if (!Number.isFinite(lastMs)) return false;
  return now.getTime() - lastMs < 24 * 60 * 60 * 1000;
}

export interface WhatsAppSendResult {
  sent: boolean;
  simulated: boolean;
  usedTemplate: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Envía un mensaje de texto libre por WhatsApp Business Cloud API (Meta).
 */
export async function sendWhatsAppTextMessage(
  toPhone: string,
  text: string,
  phoneNumberIdOverride?: string
): Promise<WhatsAppSendResult> {
  const env = getEnvConfig();
  const phoneNumberId = phoneNumberIdOverride || env.whatsappPhoneNumberId;
  if (!env.whatsappAccessToken || !phoneNumberId) {
    return { sent: false, simulated: true, usedTemplate: false };
  }

  const toDigits = phoneDigits(toPhone);
  if (!toDigits) {
    return { sent: false, simulated: false, usedTemplate: false, error: 'Teléfono destino inválido' };
  }

  try {
    const endpoint = `https://graph.facebook.com/${env.whatsappApiVersion}/${phoneNumberId}/messages`;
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
        usedTemplate: false,
        error: data.error?.message || `HTTP ${response.status}`
      };
    }

    return {
      sent: true,
      simulated: false,
      usedTemplate: false,
      messageId: data.messages?.[0]?.id
    };
  } catch (err: unknown) {
    return {
      sent: false,
      simulated: false,
      usedTemplate: false,
      error: err instanceof Error ? err.message : 'Error enviando mensaje por WhatsApp Cloud API'
    };
  }
}

/**
 * Envía una plantilla aprobada de Meta (obligatoria fuera de la ventana de 24 horas).
 */
export async function sendWhatsAppTemplateMessage(
  toPhone: string,
  templateName: string,
  languageCode: string,
  bodyParams: string[],
  phoneNumberIdOverride?: string
): Promise<WhatsAppSendResult> {
  const env = getEnvConfig();
  const phoneNumberId = phoneNumberIdOverride || env.whatsappPhoneNumberId;
  if (!env.whatsappAccessToken || !phoneNumberId) {
    return { sent: false, simulated: true, usedTemplate: true };
  }

  const toDigits = phoneDigits(toPhone);
  if (!toDigits) {
    return { sent: false, simulated: false, usedTemplate: true, error: 'Teléfono destino inválido' };
  }

  try {
    const endpoint = `https://graph.facebook.com/${env.whatsappApiVersion}/${phoneNumberId}/messages`;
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
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode },
          components: bodyParams.length > 0
            ? [
                {
                  type: 'body',
                  parameters: bodyParams.map(val => ({ type: 'text', text: val }))
                }
              ]
            : undefined
        }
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
        usedTemplate: true,
        error: data.error?.message || `HTTP ${response.status}`
      };
    }

    return {
      sent: true,
      simulated: false,
      usedTemplate: true,
      messageId: data.messages?.[0]?.id
    };
  } catch (err: unknown) {
    return {
      sent: false,
      simulated: false,
      usedTemplate: true,
      error: err instanceof Error ? err.message : 'Error enviando plantilla por WhatsApp Cloud API'
    };
  }
}

/**
 * Envía texto libre dentro de la ventana de 24h o plantilla aprobada si está fuera de ventana.
 */
export async function sendWhatsAppSmartMessage(params: {
  toPhone: string;
  text: string;
  lastInboundIso: string | null;
  templateParams: string[];
  phoneNumberId?: string;
}): Promise<WhatsAppSendResult> {
  const env = getEnvConfig();
  const inWindow = isWithin24hWindow(params.lastInboundIso);
  if (inWindow) {
    return sendWhatsAppTextMessage(params.toPhone, params.text, params.phoneNumberId);
  }
  return sendWhatsAppTemplateMessage(
    params.toPhone,
    env.whatsappReminderTemplateName,
    env.whatsappReminderTemplateLang,
    params.templateParams,
    params.phoneNumberId
  );
}

export interface IncomingMetaMessage {
  phoneNumberId?: string;
  from: string;
  name: string;
  text: string;
  messageId?: string;
}

export interface MetaStatusUpdate {
  phoneNumberId?: string;
  externalMessageId: string;
  status: WhatsAppMessage['deliveryStatus'];
  failureReason?: string;
}

/**
 * Extrae mensajes de texto entrantes desde el payload estándar de Meta Webhook.
 */
export function extractIncomingMetaMessages(payload: unknown): IncomingMetaMessage[] {
  const body = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          metadata?: { phone_number_id?: string };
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

      const phoneNumberId = value.metadata?.phone_number_id;
      const contacts = value.contacts || [];
      for (const msg of value.messages) {
        if (msg.type !== 'text' || !msg.from || !msg.text?.body) continue;
        const contact = contacts.find(c => c.wa_id === msg.from);
        results.push({
          phoneNumberId,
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

/**
 * Extrae actualizaciones de estado de entrega (sent, delivered, read, failed) de Meta Webhook.
 */
export function extractMetaStatusUpdates(payload: unknown): MetaStatusUpdate[] {
  const body = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          metadata?: { phone_number_id?: string };
          statuses?: Array<{
            id?: string;
            status?: string;
            errors?: Array<{ title?: string; message?: string }>;
          }>;
        };
      }>;
    }>;
  };

  const updates: MetaStatusUpdate[] = [];
  if (!Array.isArray(body?.entry)) return updates;

  const allowedStatuses = new Set(['sent', 'delivered', 'read', 'failed']);

  for (const entry of body.entry) {
    for (const change of entry.changes || []) {
      const value = change.value;
      if (!Array.isArray(value?.statuses)) continue;
      const phoneNumberId = value.metadata?.phone_number_id;

      for (const st of value.statuses) {
        if (!st.id || !st.status || !allowedStatuses.has(st.status)) continue;
        const errText = st.errors?.[0]?.message || st.errors?.[0]?.title;
        updates.push({
          phoneNumberId,
          externalMessageId: st.id,
          status: st.status as WhatsAppMessage['deliveryStatus'],
          failureReason: errText
        });
      }
    }
  }

  return updates;
}
