# Memoria Viva Local — MeserMobile

> Leer antes de modificar código en `MeserMobile`. Actualizar tras cada decisión de UI móvil, ajuste de conectividad LAN/Capacitor o incidente probado en servicio real (producción MVP).

## 1. Contexto MVP Actual
- **Plataforma**: Android (Capacitor 8, `com.meser.mobile`, `androidScheme: "http"`, `cleartext: true`).
- **Conectividad**: Exclusiva hacia el servidor LAN de `MeserDesktop` (`:3457/api` + SSE `/api/orders/events`).
- **Caché offline**: IndexedDB `meser-catalog` v5 (`src/lib/cache.ts`) con cola `pending-orders` (idempotencia por `clientRef`).

## 2. Preferencias de UI y Operación Confirmadas
- Interfaz móvil rápida para meseros en sala (acciones claras con una mano, feedback háptico y alertas sonoras locales `meser_bell.mp3`).
- Respetar insets/safe areas Android (`src/plugins/insets.ts`).
- **No asumir**: Si una preferencia visual, flujo de toma de pedido o manejo de errores de red no está en memoria ni en código, **preguntar al usuario** y guardar la decisión aquí.

## 3. Reglas Aprendidas en Producción MVP (Historial)
- `[2026-11-24]` **Base de memoria inicializada**: Preservar `pending-orders` en IndexedDB ante cortes Wi-Fi; verificar siempre `git diff` antes de editar y ejecutar `npm run lint` (`oxlint`) + `npm run build` antes de cerrar.
