import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export interface BackupResult {
  backupFile: string;
  checksumFile: string;
  sha256: string;
  bytes: number;
}

export function createJsonBackup(
  sourceFile = process.env.DB_FILE_PATH || path.resolve(process.cwd(), 'server', 'data', 'db.json'),
  backupDir = path.resolve(process.cwd(), 'backups')
): BackupResult {
  if (!fs.existsSync(sourceFile)) {
    throw new Error(`No existe el archivo fuente para respaldo: ${sourceFile}`);
  }
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const raw = fs.readFileSync(sourceFile);
  // Validar JSON antes de respaldar
  JSON.parse(raw.toString('utf-8'));

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `db-backup-${stamp}.json`);
  const checksumFile = `${backupFile}.sha256`;
  const sha256 = crypto.createHash('sha256').update(raw).digest('hex');

  fs.writeFileSync(backupFile, raw);
  fs.writeFileSync(checksumFile, `${sha256}  ${path.basename(backupFile)}\n`, 'utf-8');

  return {
    backupFile,
    checksumFile,
    sha256,
    bytes: raw.byteLength
  };
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const result = createJsonBackup();
  console.log(`✅ Backup creado: ${result.backupFile}`);
  console.log(`🔒 SHA-256: ${result.sha256}`);
}
