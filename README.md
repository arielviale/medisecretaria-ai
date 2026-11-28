# 🩺 MediSecretaria AI — Gestión Médica Inteligente & Secretaria Virtual 24/7

Plataforma integral de gestión para consultorios médicos con **Agenda inteligente sin doble reserva**, **Secretaria Virtual por WhatsApp**, **Historia Clínica Electrónica SOAP con exportación PDF**, **Asistente Clínico IA con control de alergias** y **arquitectura segura con JWT, RBAC y auditoría clínica**.

---

## ✨ Capacidades Principales

| Módulo | Funcionalidad |
| :--- | :--- |
| **Agenda y Turnos** | Horarios dinámicos según días laborables, inicio/fin e intervalo configurables; bloqueo estricto de colisiones (`409 Conflict`), estados `Confirmado`, `Triaje Pendiente`, `Atendido`, `Ausente` y `Cancelado`, y zona horaria explícita (`America/Argentina/Buenos_Aires`). |
| **Secretaria WhatsApp IA** | Simulador interactivo + Webhook oficial **WhatsApp Business Cloud API (Meta)** verificado con firma HMAC-SHA256 (`X-Hub-Signature-256`), triaje pre-consulta, detección de urgencias (`107` / guardia) y cancelaciones. |
| **Historia Clínica & PDFs** | Ficha completa de pacientes (alta/edición), evoluciones SOAP completas (`S`, `O`, `A`, `P`), recetas e historial clínico en PDF (`jsPDF`) con ajuste automático de márgenes y paginación sin colisión de firma. |
| **Asistente Clínico IA** | Dictado por voz + síntesis SOAP vía backend (`POST /api/ai/synthesize-soap`) compatible con **Google Gemini**, **OpenAI** o motor clínico local determinístico, extracción de signos vitales y **alertas automáticas de alergias** (ej. Penicilinas/Sulfa/AINEs). |
| **Seguridad & Ley 25.326** | Autenticación con **Scrypt + JWT (HS256)** en cookies `HttpOnly` + `Bearer`, **RBAC** (`doctor` / `admin` vs `secretary`), **Rate Limiting**, cabeceras HTTP de seguridad y registro de **Auditoría Clínica** (`audit_logs`). |
| **Recordatorios 24h & Analíticas** | Despacho automático/manual idempotente de recordatorios 24h previos y tablero de métricas operativas reales (tasa de asistencia efectiva, ingresos particulares vs. coberturas y distribución de obras sociales). |

---

## 🏗️ Arquitectura del Sistema

```mermaid
flowchart LR
    UI["Frontend React 18 + Vite + Tailwind v4"] -->|"Cookies HttpOnly / JWT Bearer"| API["API Express + TypeScript"]
    WA["WhatsApp Cloud API (Meta)"] -->|"Webhook HMAC-SHA256"| API
    API -->|"RBAC + Rate Limit + Validación"| SEC["Módulo de Seguridad & Audit Log"]
    API -->|"Horarios reales"| AVAIL["Availability & Scheduler 24h"]
    API -->|"SOAP + Triaje"| LLM["LLM Service (Gemini / OpenAI / Local)"]
    API -->|"Persistencia atómica / SQL Ready"| DB["db.json Atómico / PostgreSQL + Supabase RLS"]
```

---

## 🚀 Inicio Rápido (Desarrollo Local)

### Requisitos
* **Node.js** `>= 20.x` (probado con Node 22)
* **npm** `>= 10.x`

### Instalación y ejecución

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar variables de entorno (opcional para modo local; usa valores demo seguros por defecto)
cp .env.example .env

# 3. Iniciar Frontend (Vite :5173) y Backend (Express :3001) en paralelo
npm run dev
```

Si necesitás probar el micrófono web desde un teléfono móvil en tu red local (Chrome/Safari exigen HTTPS):
```bash
npm run dev:https
```

### Credenciales Demo por Defecto

| Rol | Correo | Contraseña | Permisos |
| :--- | :--- | :--- | :--- |
| **Médico / Admin** | `dr.gonzalez@medisecretaria.ai` | `MediPro2026!` | Acceso completo: Agenda, Pacientes, Historias Clínicas, Asistente SOAP, Configuración y Auditoría. |
| **Secretaría (RBAC)** | `secretaria@medisecretaria.ai` | `Secre2026!` | Agenda, Pacientes (alta/edición filiatoria), WhatsApp, Recordatorios 24h y Analíticas. Sin edición de evoluciones SOAP ni configuración médica. |

---

## 🧪 Calidad, Tipado y Pruebas Automatizadas

```bash
# Verificación estricta de TypeScript (strict, noUnusedLocals, noUnusedParameters)
npx tsc --noEmit

# Suite de pruebas unitarias y de integración API (en memoria, sin modificar db.json)
npm test

# Build de producción
npm run build
```

---

## ☁️ Despliegue en Producción (Render + Supabase + Meta + LLM)

1. **Base de datos (Supabase / PostgreSQL):**
   * Ejecutá la migración inicial [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) en tu instancia de PostgreSQL o Supabase. Incluye claves foráneas, índice único anti-overbooking y políticas **Row Level Security (RLS)**.
   * Configurá `DATABASE_URL` en tus variables de entorno.
2. **IA Clínica Real:**
   * Configurá `LLM_PROVIDER=gemini` junto con `GEMINI_API_KEY` (o `LLM_PROVIDER=openai` con `OPENAI_API_KEY`). Si no se provee clave, el sistema opera con el motor clínico local como fallback seguro.
3. **WhatsApp Business Cloud API (Meta):**
   * Configurá `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` y `WHATSAPP_APP_SECRET`.
   * Apuntá el Webhook de Meta a `https://tu-dominio.com/api/webhooks/whatsapp`.
4. **Endurecimiento en Producción:**
   * Definí un `JWT_SECRET` largo y aleatorio (`render.yaml` lo autogenera).
   * Configurá `ALLOWED_ORIGINS` con tu dominio productivo.
   * Establecé `ENABLE_DEMO_MODE=false` para desactivar el acceso demo de 1 clic y `/api/reset-demo`.

---

## 📁 Estructura del Proyecto

```text
├── .github/workflows/       # Keep-alive preventivo en Render
├── server/
│   ├── aiSecretary.ts       # Motor conversacional de WhatsApp (disponibilidad real y triaje)
│   ├── availability.ts      # Cálculo de horarios libres y detección de conflictos
│   ├── db.ts                # Persistencia atómica, integridad referencial, usuarios y audit logs
│   ├── env.ts               # Configuración tipada desde variables de entorno
│   ├── index.ts             # Servidor Express, rutas protegidas, RBAC, webhooks y rate limiting
│   ├── llmService.ts        # Integración Gemini / OpenAI con fallback local y control de alergias
│   ├── reminderScheduler.ts # Despacho idempotente de recordatorios 24h
│   ├── security.ts          # Scrypt, JWT HS256, cookies HttpOnly, RBAC y rate limiter
│   └── whatsappCloud.ts     # Cliente y verificación HMAC para Meta WhatsApp Cloud API
├── src/
│   ├── components/          # Vistas React (Agenda, WhatsApp, HC/PDF, Asistente IA, Analíticas, Settings)
│   ├── types/               # Contratos TypeScript compartidos Frontend/Backend
│   └── utils/               # API client, fechas Argentina (UTC-3), teléfonos y parser clínico
├── supabase/migrations/     # Esquema PostgreSQL/Supabase con RLS e índices
├── tests/                   # Pruebas automatizadas (node:test + tsx)
├── .env.example             # Plantilla documentada de variables de entorno
└── render.yaml              # Manifiesto de despliegue en Render
```

---

## 🗺️ Roadmap de Evolución

* **Fase 1 — Saneamiento Crítico (Completada ✅):** Zona horaria `America/Argentina/Buenos_Aires`, integridad paciente-turno, disponibilidad real anti-overbooking, parser SOAP local, PDFs paginados y suite de tests.
* **Fase 2 — Arquitectura de Producción (Completada ✅):** JWT + Scrypt + RBAC, auditoría clínica, esquema SQL PostgreSQL/Supabase con RLS, integración Gemini/OpenAI, WhatsApp Business Cloud API con firma HMAC y recordatorios 24h.
* **Fase 3 — Acabado Enterprise (Próxima):** Enrutamiento con React Router + TanStack Query, code-splitting del bundle frontend, adaptador completo de consultas SQL en runtime sobre PostgreSQL/Supabase, transcripción de audio en servidor y pipeline CI en GitHub Actions.
