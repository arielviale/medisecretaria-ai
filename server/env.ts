export interface EnvConfig {
  nodeEnv: string;
  port: number;
  jwtSecret: string;
  jwtTtlSeconds: number;
  allowedOrigins: string[];
  enableDemoMode: boolean;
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
  databaseUrl: string;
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
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const openaiApiKey = (process.env.OPENAI_API_KEY || '').trim();

  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT) || 3001,
    jwtSecret: process.env.JWT_SECRET || 'dev-only-medisecretaria-jwt-secret-change-in-prod',
    jwtTtlSeconds: Number(process.env.JWT_TTL_SECONDS) || 8 * 60 * 60,
    allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
    enableDemoMode: process.env.ENABLE_DEMO_MODE !== 'false',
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
    databaseUrl: (process.env.DATABASE_URL || '').trim()
  };
}
