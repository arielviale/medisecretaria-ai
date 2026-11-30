export const DEV_ONLY_JWT_FALLBACK = 'dev-only-medisecretaria-jwt-secret-change-in-prod';

export interface EnvConfig {
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  jwtTtlSeconds: number;
  allowedOrigins: string[];
  enableDemoMode: boolean;
  dataEncryptionKey: string;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  llmProvider: 'gemini' | 'openai' | 'local';
  whatsappVerifyToken: string;
  whatsappAccessToken: string;
  whatsappPhoneNumberId: string;
  whatsappAppSecret: string;
  whatsappApiVersion: string;
  whatsappReminderTemplateName: string;
  whatsappReminderTemplateLang: string;
  prescriptionProvider: string;
  databaseUrl: string;
  adminEmail: string;
  adminPassword: string;
  secretaryPassword: string;
}

function resolveLlmProvider(
  explicitProvider: string | undefined,
  geminiKey: string,
  openaiKey: string
): 'gemini' | 'openai' | 'local' {
  const normalized = (explicitProvider || '').trim().toLowerCase();
  if (normalized === 'gemini' && geminiKey) return 'gemini';
  if (normalized === 'openai' && openaiKey) return 'openai';
  if (normalized === 'local') return 'local';

  if (geminiKey) return 'gemini';
  if (openaiKey) return 'openai';
  return 'local';
}

export function getEnvConfig(): EnvConfig {
  const nodeEnv = (process.env.NODE_ENV || 'development').trim();
  const isProd = nodeEnv === 'production';
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiApiKey = (process.env.OPENAI_API_KEY || '').trim();

  // En producción la demo arranca apagada por defecto salvo habilitación explícita
  const rawDemo = (process.env.ENABLE_DEMO_MODE || '').trim().toLowerCase();
  const enableDemoMode = isProd ? rawDemo === 'true' : rawDemo !== 'false';

  const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
  const jwtSecret = rawJwtSecret || (isProd ? '' : DEV_ONLY_JWT_FALLBACK);

  return {
    nodeEnv,
    port: Number(process.env.PORT) || 3001,
    jwtSecret,
    jwtTtlSeconds: Number(process.env.JWT_TTL_SECONDS) || 8 * 60 * 60,
    allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
    enableDemoMode,
    dataEncryptionKey: (process.env.DATA_ENCRYPTION_KEY || '').trim(),
    geminiApiKey,
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
    openaiApiKey,
    openaiModel: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
    llmProvider: resolveLlmProvider(process.env.LLM_PROVIDER, geminiApiKey, openaiApiKey),
    whatsappVerifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || '').trim(),
    whatsappAccessToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    whatsappPhoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    whatsappAppSecret: (process.env.WHATSAPP_APP_SECRET || '').trim(),
    whatsappApiVersion: (process.env.WHATSAPP_API_VERSION || 'v21.0').trim(),
    whatsappReminderTemplateName: (process.env.WHATSAPP_REMINDER_TEMPLATE_NAME || 'recordatorio_turno_24h').trim(),
    whatsappReminderTemplateLang: (process.env.WHATSAPP_REMINDER_TEMPLATE_LANG || 'es_AR').trim(),
    prescriptionProvider: (process.env.PRESCRIPTION_PROVIDER || 'none').trim(),
    databaseUrl: (process.env.DATABASE_URL || '').trim(),
    adminEmail: (process.env.ADMIN_EMAIL || 'dr.gonzalez@medisecretaria.ai').trim(),
    adminPassword: (process.env.ADMIN_PASSWORD || '').trim(),
    secretaryPassword: (process.env.SECRETARY_PASSWORD || '').trim()
  };
}

/**
 * Valida invariantes críticos de seguridad en entorno productivo (fail-fast).
 */
export function validateProductionEnv(env = getEnvConfig()): void {
  if (env.nodeEnv !== 'production') return;

  if (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret === DEV_ONLY_JWT_FALLBACK) {
    throw new Error(
      'ERROR FATAL DE SEGURIDAD: JWT_SECRET debe estar configurado en producción con al menos 32 caracteres aleatorios.'
    );
  }
}
