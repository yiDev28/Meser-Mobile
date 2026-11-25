---
name: mobile-lan-capacitor
description: >-
  Patrones autónomos de MeserMobile: comunicación LAN con MeserDesktop (:3457),
  descubrimiento de red, QR MLKit, caché offline IndexedDB (idb), SSE en vivo,
  Capacitor 8 Android y verificación QA (oxlint + build). Activar al trabajar
  en cualquier tarea dentro de MeserMobile.
---

# Skill Local: LAN, Offline IndexedDB y Capacitor 8 (`MeserMobile`)

## 1. Contrato con `MeserDesktop` LAN (`src/lib/api.ts`, `src/lib/types.ts`)
- Base URL: `http://<host>:3457/api` (timeout 30s).
- Envelope obligatorio: `{ code, msg, data }` (`code === 0` ok, `code === 409` `TABLE_OCCUPIED_CODE`).
- Descubrimiento LAN (`src/lib/discovery.ts`): escanea subred en `:3457/api/info` (concurrencia 20, timeout 900ms) + escaneo QR (`@capacitor-mlkit/barcode-scanning`).
- **Handoff**: Si una feature requiere un campo o endpoint nuevo en `:3457`, no inventes contratos; entrega un bloque de Handoff para `MeserDesktop` manteniendo retrocompatibilidad con versiones previas.

## 2. Caché Offline y Cola de Pedidos (`src/lib/cache.ts`)
- Base `meser-catalog` (`DB_VERSION = 5`): stores `meta`, `menu`, `order-types`, `tables`, `pending-orders`, `orders`, `product-stats`, `product-images`.
- **Regla de oro offline**: Un pedido en `pending-orders` solo se elimina cuando Desktop confirma `code === 0` o el mesero lo descarta/resuelve. Enviar siempre `clientRef` (`localId`) para garantizar idempotencia en `MeserDesktop`.
- Al agregar stores nuevos, incrementar `DB_VERSION` de forma estrictamente aditiva en `upgrade(db)`.

## 3. Particularidades Android / Capacitor 8
- Mantener en `capacitor.config.ts`: `androidScheme: "http"`, `cleartext: true`, `allowMixedContent: true` (el POS Desktop en LAN usa HTTP).
- Respetar safe areas (`src/plugins/insets.ts`), teclado (`@capacitor/keyboard`), haptics (`@capacitor/haptics`) y notificaciones locales (`@capacitor/local-notifications`).

## 4. QA y Protección de Cambios (Obligatorio)
1. Revisa `git status` y `git diff` antes de editar y antes de cerrar; no sobrescribas cambios manuales ni corras comandos Git destructivos.
2. Ejecuta siempre antes de terminar:
```powershell
npm run lint
npm run build
```
3. Si hubo cambios en plugins o configuración nativa, recuerda al usuario correr `npm run android:sync` o `npm run android:apk`.
4. Actualiza `.agents/memory/MEMORY.md` con cualquier decisión UI o bug resuelto en pruebas reales.
