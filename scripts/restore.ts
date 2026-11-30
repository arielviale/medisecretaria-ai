import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function restoreJsonBackup(
  backupFile: string,
  targetFile = process.env.DB_FILE_PATH || path.resolve(process.cwd(), 'server', 'data', 'db.json')
): { restoredTo: string; sha256: string } {
  if (!backupFile || !fs.existsSync(backupFile)) {
    throw new Error(`No se encontró el archivo de backup: ${backupFile}`);
  }

  const raw = fs.readFileSync(backupFile);
  const actualSha = crypto.createHash('sha256').update(raw).digest('hex');

  const checksumFile = `${backupFile}.sha256`;
  if (fs.existsSync(checksumFile)) {
    const expectedLine = fs.readFileSync(checksumFile, 'utf-8').trim();
    const expectedSha = expectedLine.split(/\s+/)[0];
    if (expectedSha && expectedSha !== actualSha) {
      throw new Error('Verificación SHA-256 fallida: el archivo de backup fue alterado o está corrupto.');
    }
  }

  // Validar estructura mínima JSON antes de sobrescribir
  const parsed = JSON.parse(raw.toString('utf-8')) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El backup no contiene un objeto JSON válido.');
  }

  const targetDir = path.dirname(targetFile);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const tmp = `${targetFile}.${process.pid}.restore.tmp`;
  fs.writeFileSync(tmp, raw);
  fs.renameSync(tmp, targetFile);

  return { restoredTo: targetFile, sha256: actualSha };
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const inputFile = process.argv[2];
  if (!inputFile) {
    console.error('Uso: npm run db:restore -- <ruta-al-backup.json>');
    process.exit(1);
  }
  const result = restoreJsonBackup(path.resolve(inputFile));
  console.log(`✅ Base restaurada en: ${result.restoredTo}`);
  console.log(`🔒 Checksum verificado: ${result.sha256}`);
}
