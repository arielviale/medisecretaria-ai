import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';

async function runMigrations() {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) {
    console.error('❌ Falta DATABASE_URL para ejecutar migraciones en PostgreSQL.');
    process.exit(1);
  }

  const useSsl = !databaseUrl.includes('localhost') && !databaseUrl.includes('127.0.0.1');
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : false
  });

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql') && !f.includes('rollback'))
      .sort();

    for (const file of files) {
      const exists = await pool.query('SELECT 1 FROM schema_migrations WHERE version = $1', [file]);
      if ((exists.rowCount || 0) > 0) {
        console.log(`⏭️  Migración ya aplicada: ${file}`);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      console.log(`🚀 Aplicando migración: ${file}...`);
      await pool.query('BEGIN');
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
      await pool.query('COMMIT');
      console.log(`✅ Migración completada: ${file}`);
    }
  } catch (err) {
    await pool.query('ROLLBACK').catch(() => {});
    console.error('❌ Error aplicando migraciones:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigrations();
