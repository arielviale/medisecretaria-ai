import { Pool } from 'pg';
import { getEnvConfig } from './env.js';
import { JsonRepository } from './jsonRepository.js';
import { PostgresRepository } from './pgRepository.js';
import type { DataRepository } from './repository.js';

export async function initializeRepository(): Promise<DataRepository> {
  const env = getEnvConfig();

  if (env.databaseUrl) {
    const useSsl = !env.databaseUrl.includes('localhost') && !env.databaseUrl.includes('127.0.0.1');
    const pool = new Pool({
      connectionString: env.databaseUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000
    });

    try {
      await pool.query('SELECT 1');
      return new PostgresRepository(pool);
    } catch (err: unknown) {
      await pool.end().catch(() => {});
      const message = err instanceof Error ? err.message : String(err);
      if (env.nodeEnv === 'production') {
        throw new Error(
          `ERROR FATAL DE PERSISTENCIA: DATABASE_URL configurada pero PostgreSQL no respondió (${message}). Se aborta el arranque para evitar caer a almacenamiento efímero.`
        );
      }
      console.warn(`[DB] No se pudo conectar a PostgreSQL en desarrollo (${message}). Usando JsonRepository local.`);
    }
  }

  return new JsonRepository();
}
