# Memoria Viva Local — MeserMobile

> Leer antes de modificar código en `MeserMobile`. Actualizar tras cada decisión de UI móvil, ajuste de conectividad LAN/Capacitor o incidente probado en servicio real (producción MVP).

## 1. Contexto MVP Actual
- **Plataforma**: Android (Capacitor 8, `com.meser.mobile`, `androidScheme: "http"`, `cleartext: true`).
- **Conectividad**: Exclusiva hacia el servidor LAN de `MeserDesktop` (`:3457/api` + SSE `/api/orders/events`).
- **Caché offline**: IndexedDB `meser-catalog` v5 (`src/lib/cache.ts`) con cola `pending-orders` (idempotencia por `clientRef`).

## 2. Preferencias de UI y Operación Confirmadas
- **Sistema de diseño "Fuego & Espresso" + "Comanda de Servicio"** (`@fontsource-variable/inter` local con `tabular-nums`, `lucide-react` + SVG estilo Lucide para moto de delivery y mesa real; `react-icons` retirado).
- **Tema Claro + Oscuro Espresso nocturno** (`ThemeContext` con `@capacitor/preferences` + `@capacitor/status-bar`): degradé Brasa → Llama (`#FF330F` → `#FB7318`) como protagonista en CTAs, botón central, cabeceras en Claro y **siempre en los heros de `ConnectPage`, `LoginPage` y `ChangePinPage` (también en Oscuro)**; Espresso nocturno (`#120B08` / `#1D130E` / `#160E0A`) en Oscuro operativo.
- **No mostrar IP/puerto fuera de `ConnectPage`**: en Login, Órdenes y Perfil mostrar únicamente el estado de conexión (`ServerStatus`: En línea / Conectando / Sin conexión).
- **Reglas visuales confirmadas en dispositivo real**:
  - **Cero barras de `3px/4px`** pegadas a bordes de cards y cero cuadritos genéricos de ícono repetitivos.
  - Órdenes con estética de **Comanda** (encabezado de tipo con ícono + `#orden` + reloj, título y monto COP frente a frente, pie punteado `border-dashed` con estado e ítems).
  - Filtros de tipo sin `"Todas"` (ícono arriba + label abajo + reset automático al volver a Órdenes); mesas como fichas de salón con **ícono de mesa bistró con 2 sillas**; **moto de delivery con caja** para `DELIVERY`.
  - **Paleta fija de tipos de pedido (`orderTypeColor`)** unificada en todas las vistas (filtros, comandas, Paso 0, punto en header y detalle — Opción C Llama · Esmeralda · Azul): `ONSITE` `#D95D0B`/`#FB923C`, `CARRY` `#059669`/`#34D399`, `DELIVERY` `#1D4ED8`/`#60A5FA`.
  - **Inputs con 1 solo borde limpio** (sin doble borde `outline` + `border`), **nombre del establecimiento siempre completo** (nunca `truncate`), **`BottomNav` con ícono arriba + label debajo**, y **notas de producto/orden en Bottom Sheet (`Sheet keyboardAware`)** pegado justo encima del teclado (sin doble compensación con `visualViewport`), con **Cancelar** + **Guardar nota** abajo y botón eliminar (`DeleteIcon`) en la esquina superior derecha solo al editar.
- Interfaz móvil rápida para meseros en sala (acciones claras con una mano, feedback háptico y alertas sonoras locales `meser_bell.mp3`).
- Respetar insets/safe areas Android (`src/plugins/insets.ts`).
- **No asumir**: Si una preferencia visual, flujo de toma de pedido o manejo de errores de red no está en memoria ni en código, **preguntar al usuario** y guardar la decisión aquí.

## 3. Reglas Aprendidas en Producción MVP (Historial)
- `[2026-12-08]` **Auto-Redescubrimiento LAN (DHCP)**: Ante fallo de red (timeout 8s) o `HTTP 503` en `ApiClient` o corte SSE (`notify.ts`), `AuthContext.rediscoverServer()` escanea la LAN en segundo plano filtrando estrictamente por `clientId` y `terminalMode === "SERVER"` (deduplicado + cooldown 8s), actualiza la IP guardada **sin cerrar sesión**, reintenta la petición original, reconecta SSE y vacía automáticamente `pending-orders` (`flushPending(true)`).
- `[2026-12-03]` **Descarga e instalación nativa de APK in-app**: `ApkUpdaterPlugin.java` descarga el APK en segundo plano desde `https://meser-updates.yiduard.dev/meser-mobile/`, valida SHA-256 y abre el instalador nativo Android vía `FileProvider` (`REQUEST_INSTALL_PACKAGES`).
- `[2026-12-02]` **Compilación Release, Firma y Publicación**: Versión única en `package.json` (`versionName` y `versionCode = major*10000 + minor*100 + patch` calculados automáticamente en `android/app/build.gradle` y `__APP_VERSION__` inyectado en Vite). Firma release vía `android/meser-mobile-release.jks` + `android/keystore.properties` (ambos ignorados en Git; generador en `scripts/generate-keystore.mjs`). Gradle autodetecta `JAVA_HOME`/JBR vía `scripts/run-gradle.mjs`. Publicación atómica con `npm run publish:server` hacia `https://meser-updates.yiduard.dev/meser-mobile/` (`Meser-Mobile.apk` + `latest.json`), con aviso in-app no intrusivo en Perfil (`src/lib/updates.ts`, silencioso si no hay internet).
- `[2026-12-01]` **Glass Sutil Mobile**: Implementado fondo degradé cálido, BottomNav, Bottom Sheets y modales con Glass Sutil optimizado para Android WebView (`blur(10px) saturate(155%)`), degradé Brasa→Llama vivo en Oscuro (`.dark`) y 0 franjas de color en cards.
- `[2026-11-24]` **Base de memoria inicializada**: Preservar `pending-orders` en IndexedDB ante cortes Wi-Fi; verificar siempre `git diff` antes de editar y ejecutar `npm run lint` (`oxlint`) + `npm run build` antes de cerrar.
