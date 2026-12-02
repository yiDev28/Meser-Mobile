# AGENTS.md — MeserMobile (App Android para Meseros)

Guía de referencia para agentes trabajando dentro de **MeserMobile**, la app móvil companion para meseros en sala construida con **React 19**, **Vite 8**, **TypeScript 6**, **Tailwind CSS v4**, **Capacitor 8 (Android)**, **IndexedDB (`idb`)** y **MLKit Barcode Scanning**.

> **Sesión autónoma**: Este repositorio es un repo Git independiente. Consulta siempre `.agents/memory/MEMORY.md` y el skill local `.agents/skills/mobile-lan-capacitor/SKILL.md`. Si trabajas desde la raíz `D:/Proyectos/Meser`, coordina contratos con `../.agents/memory/contracts-matrix.md`.

---

## 1. Arquitectura y Estructura

```text
src/
├── App.tsx                  # Orquestador de vistas y navegación principal
├── context/AuthContext.tsx  # Sesión PIN/password, token JWT y reconexión
├── lib/
│   ├── api.ts               # ApiClient HTTP hacia MeserDesktop LAN (:3457/api)
│   ├── cache.ts             # IndexedDB "meser-catalog" (v5): menú, mesas, órdenes, pending-orders, imágenes
│   ├── discovery.ts         # Escaneo automático de subred LAN en puerto 3457 (/api/info)
│   ├── images.ts            # Resolución y caché local de imágenes desde Desktop LAN
│   ├── notify.ts            # Notificaciones locales (@capacitor/local-notifications) y haptics
│   ├── storage.ts           # Preferencias persistentes (@capacitor/preferences)
│   └── types.ts             # DTOs compartidos con MeserDesktop LAN
├── pages/                   # ConnectPage, LoginPage, ChangePinPage, HomePage, NewOrderPage, OrderDetailPage
├── components/              # AppShell, ui, kit, icons
└── plugins/                 # Wrappers nativos (insets.ts, networkInfo.ts)
```

---

## 2. Comandos Exactos (`npm`)

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite |
| `npm run lint` | Linter rápido con `oxlint` |
| `npm run build` | Verificación TypeScript + bundle producción (`tsc -b && vite build`) |
| `npm run preview` | Previsualizar build web |
| `npm run android:sync` | Build + `cap sync android` |
| `npm run android:apk` | Build + sync + compilación APK debug (`gradlew.bat assembleDebug`) |

---

## 3. Comunicación con Otros Módulos

- **Único backend de MeserMobile**: el servidor **Express LAN (`:3457`) de `MeserDesktop`**. MeserMobile **NO** se conecta directamente a `meser-api` ni a Supabase.
- **Contrato HTTP**: Envelope `{ code, msg, data }` (`code === 0` éxito, `code === 409` `TABLE_OCCUPIED_CODE` mesa ocupada).
- **Stream en vivo (SSE)**: `/api/orders/events` con eventos `order-status`, `order-created`, `order-updated`, `order-lock-changed`, `tables-updated`, `catalog-updated`.
- **Idempotencia offline**: Los pedidos creados sin Wi-Fi estable se almacenan en IndexedDB (`pending-orders`) y deben enviar `clientRef = localId` al reintentar contra `POST /api/orders` en `MeserDesktop`.
- **Si un cambio requiere modificar el servidor LAN**: advierte al usuario y redacta un bloque de **Handoff → `MeserDesktop`** indicando endpoint, payload, respuesta y compatibilidad hacia atrás con APKs ya instalados.

---

## 4. Reglas Críticas (Producción MVP, Memoria y Protección de Cambios)

1. **No sobrescribir cambios manuales externos**:
   - Lee el archivo actual justo antes de editarlo y revisa `git status` / `git diff` antes de tocar nada.
   - Ediciones quirúrgicas mínimas; prohibido ejecutar `git checkout --`, `git reset --hard` o `git clean -fd`.
2. **Producción MVP y Retrocompatibilidad**:
   - Nunca rompas `capacitor.config.ts` (`androidScheme: "http"`, `cleartext: true`, `allowMixedContent: true`) ya que el servidor LAN es HTTP local.
   - Si agregas stores o campos en `src/lib/cache.ts`, incrementa `DB_VERSION` de forma aditiva sin destruir `pending-orders` existentes.
   - Nunca descartes pedidos en `pending-orders` ante errores de red; solo elimina un pendiente cuando Desktop confirme `code === 0` o el usuario lo resuelva explícitamente.
3. **Memoria Viva vs. Preguntar**:
   - Consulta `.agents/memory/MEMORY.md` antes de proponer cambios de UI o flujo.
   - Si una preferencia visual, interacción táctil o regla operativa no está definida, **pregunta al usuario** con opciones concretas y persiste su decisión en `.agents/memory/MEMORY.md`.
4. **Verificación obligatoria antes de cerrar**:
   - Ejecuta `npm run lint` y `npm run build` y confirma 0 errores.
5. **Equipo de subagentes locales** (`.agents/plugins/meser-mobile-team/agents/`): En sesiones aisladas de `MeserMobile`, actúa como Orquestador y escala cuando convenga a `mobile-negocio` (`inherit`, proactivo en features/flujos/UX), `mobile-dev` (`inherit`, o `flash` en ajustes simples), `mobile-qa` (`flash`) y `mobile-docs` (`flash_lite`).
