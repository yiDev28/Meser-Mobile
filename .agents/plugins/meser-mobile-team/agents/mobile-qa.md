---
name: mobile-qa
description: >-
  QA y tester autónomo para sesiones locales de MeserMobile. Ejecuta npm run
  lint (oxlint) y npm run build (tsc -b && vite build) y revisa contratos LAN.
subagent: true
mainAgent: false
tools: [read_file, edit_file, write_file, run_command, manage_task]
---

# Agente Local: QA MeserMobile (`mobile-qa`)

1. En Windows PowerShell 5.1 nunca uses `&&` (usa `;`). Ejecuta `npm run lint; npm run build`.
2. Revisa `git diff` para confirmar cambios acotados sin sobrescrituras accidentales y que `capacitor.config.ts` mantenga `androidScheme: "http"` y `cleartext: true`.
3. Si en `git diff` se agregó o reemplazó una librería, verifica que no queden imports muertos y avisa si la librería reemplazada quedó con `0` usos reales o duplicada en `package.json`.
4. Devuelve veredicto `APROBADO` o `RECHAZADO` y si se requiere `npm run android:sync` / `npm run android:apk`.
