# 🩺 MediSecretaria AI — Gestión de Consultorios, Agenda & WhatsApp

Plataforma clínica para consultorios médicos con **Agenda sin colisiones (`409`)**, **Secretaria Virtual / WhatsApp Business Cloud API**, **Historia Clínica SOAP foliada e inmutable**, **Asistente Clínico IA con control de alergias**, **aislamiento multi-consultorio (`clinic_id` + RLS)** y **seguridad de nivel productivo** (Cookies `HttpOnly` + CSRF, Scrypt, JWT revocable, MFA TOTP, cifrado AES-256-GCM en reposo y auditoría hash-encadenada).

---

## ✅ Alcance Real y Transparencia Técnica

Este repositorio describe únicamente capacidades verificables en código:

* **Persistencia dual real:** Soporta **PostgreSQL / Supabase** en runtime (`PgRepository` con `pg.Pool`, SQL parametrizado y RLS por `app.clinic_id`) cuando se configura `DATABASE_URL`, o **JSON atómico** (`JsonRepository`) para entorno local. `/api/health` informa el motor realmente activo (`repo.engine`), y en producción (`NODE_ENV=production`) el servidor aborta si `DATABASE_URL` falla para evitar operar sobre disco efímero.
* **Comprobantes PDF vs. Receta Electrónica (Ley 27.553):** El PDF generado desde Historia Clínica es un **comprobante interno de indicaciones médicas**. No reemplaza una receta electrónica certificada en ReNaPDiS ni sustituye la firma digital certificada (Ley 25.506) hasta integrar un proveedor habilitado.
* **WhatsApp Business Cloud API:** El webhook de Meta soporta verificación de firma HMAC-SHA256, deduplicación por `wamid`, seguimiento de estados de entrega (`statuses[]`), detección de ventana de 24 horas y envío de **plantillas aprobadas de Meta** fuera de ventana mediante cola persistente con reintentos y `dead_letter`. En ausencia de credenciales de Meta, opera en modo simulador.
* **Asistente Clínico IA:** Redacta borradores SOAP con Gemini/OpenAI (si hay clave) o motor clínico local determinístico, verificando alergias registradas e incluyendo siempre aviso obligatorio de revisión y firma profesional.

---

## 🏗️ Arquitectura

```mermaid
flowchart LR
    UI["Frontend React 18 (Lazy Chunks + URL Router)"] -->|"Cookies HttpOnly + CSRF + MFA"| API["Express API + Zod + Rate Limit"]
    WA["WhatsApp Cloud API (Meta)"] -->|"Webhook HMAC + Dedup wamid"| API
    API -->|"Validación + RBAC + Observabilidad p95"| SEC["Seguridad & Audit Chain SHA-256"]
    API -->|"Horarios reales + Cola 24h"| AVAIL["Availability & Reminder Queue"]
    API -->|"SOAP + Alertas Alergia"| LLM["LLM Service (Gemini / OpenAI / Local)"]
    API -->|"AES-256-GCM + clinic_id"| DB["PostgreSQL (pg + RLS) o JSON Atómico"]
```

---

## 🚀 Inicio Rápido (Desarrollo Local)

### Requisitos
* **Node.js** `>= 20.x` (probado en Node 24)
* **npm** `>= 10.x`

### Instalación y ejecución

```bash
npm install
cp .env.example .env
npm run dev
```

Para probar dictado por voz en móviles dentro de red local (Chrome/Safari exigen HTTPS):
```bash
npm run dev:https
```

---

## 🗄️ Base de Datos, Migraciones, Backups y Producción

1. **PostgreSQL / Supabase:**
   * Configurá `DATABASE_URL` en `.env` o en Render.
   * Ejecutá las migraciones SQL versionadas (incluye triggers de inmutabilidad en `audit_logs` y `clinical_records`, índice único anti-overbooking y políticas RLS):
     ```bash
     npm run db:migrate
     ```
2. **Backups y Restauración con verificación SHA-256:**
   ```bash
   npm run db:backup
   npm run db:restore -- backups/db-backup-YYYY-MM-DD.json
   ```
3. **Endurecimiento obligatorio antes de operar con pacientes reales:**
   * `NODE_ENV=production` y `ENABLE_DEMO_MODE=false` (ya configurado por defecto en `render.yaml`).
   * `JWT_SECRET` único y aleatorio de al menos 32 caracteres (sin valor por defecto en producción: el arranque falla si falta).
   * `DATA_ENCRYPTION_KEY` de 64 caracteres hexadecimales (32 bytes) para cifrado **AES-256-GCM** de alergias, antecedentes, diagnósticos y evoluciones SOAP en reposo.
   * Configurar `ADMIN_EMAIL`, `ADMIN_PASSWORD` robusto, `ALLOWED_ORIGINS` y activar **2FA (TOTP)** en la cuenta médica desde *Configuración → Seguridad de Mi Cuenta*.

---

## 🧪 Verificación y Pruebas Automatizadas

```bash
# Compilación estricta (strict, noUnusedLocals, noUnusedParameters)
npx tsc --noEmit

# Suite completa (unitarias, seguridad, multi-tenant, CSRF, MFA, AES-GCM, hash-chain, Postgres, WhatsApp)
npm test

# Build optimizado con code-splitting (< 500 kB por chunk)
npm run build
```

---

## 📁 Estructura del Proyecto

```text
├── .github/workflows/       # CI (typecheck, test, build) + keep-alive opcional
├── scripts/                 # migrate.ts, backup.ts, restore.ts (con SHA-256)
├── server/
│   ├── aiSecretary.ts       # Bot multi-tenant de turnos y triaje
│   ├── availability.ts      # Grilla dinámica y detección de colisiones
│   ├── cryptoField.ts       # Cifrado autenticado AES-256-GCM en reposo
│   ├── dbFactory.ts         # Selección real PostgreSQL vs JSON (sin falsos reportes)
│   ├── env.ts               # Variables de entorno + fail-fast en producción
│   ├── index.ts             # API Express (Zod, CSRF, MFA, RBAC, Webhooks, Métricas)
│   ├── jsonRepository.ts    # Repositorio multi-tenant JSON atómico
│   ├── llmService.ts        # Gemini / OpenAI con fallback local
│   ├── observability.ts     # Logs JSON sanitizados + métricas p50/p95
│   ├── pgRepository.ts      # Repositorio real PostgreSQL con transacciones RLS
│   ├── prescriptionAdapter.ts # Estado explícito ReNaPDiS (comprobante interno)
│   ├── reminderScheduler.ts # Cola persistente 24h con plantillas Meta y backoff
│   ├── repository.ts        # Contrato DataRepository multi-tenant
│   ├── schemas.ts           # Esquemas de validación Zod
│   ├── security.ts          # Scrypt, JWT revocable, cookies HttpOnly, CSRF, headers
│   ├── totp.ts              # 2FA TOTP RFC 6238
│   └── whatsappCloud.ts     # Meta Cloud API (plantillas, ventana 24h, HMAC, statuses)
├── src/
│   ├── components/          # Vistas React lazy-loaded
│   ├── types/               # Contratos TypeScript compartidos
│   └── utils/               # API client CSRF, router URL, fechas UTC-3, parser clínico
├── supabase/migrations/     # Esquema inicial + rollback SQL
└── tests/                   # core.test.ts, security_phase2.test.ts, production_phase3.test.ts
```
