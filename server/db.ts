export { JsonRepository as Database, DEFAULT_CLINIC_ID } from './jsonRepository.js';
export type { JsonDatabaseSchema as DatabaseSchema } from './jsonRepository.js';
export type { DataRepository, StoredUserRecord, SessionRecord, PasswordResetRecord } from './repository.js';
export { ConflictError } from './repository.js';
export { initializeRepository } from './dbFactory.js';
