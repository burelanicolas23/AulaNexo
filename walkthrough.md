# Security Summary

Se realizó una auditoría integral de calidad, privacidad y seguridad sobre **AulaNexo** cubriendo autenticación y control de acceso por rol (RBAC), protección de rutas, gestión exclusiva en servidor de la clave de Gemini API, validación de entradas y salidas de IA, prevención de datos personales sensibles de estudiantes (PII), limpieza de datos de prueba, prevención de envíos duplicados, confirmaciones antes de archivar o desactivar registros, estados vacíos y de carga, diseño responsive y accesibilidad.

## Files Reviewed

- `server.ts`
- `src/firebase.ts`
- `src/auth/rbac.ts`
- `src/utils/piiValidation.ts`
- `src/utils/lessonPlanValidation.ts`
- `src/utils/evaluationValidation.ts`
- `src/utils/materialAdaptationValidation.ts`
- `src/data/initialData.ts`
- `src/context/AulaNexoContext.tsx`
- `src/components/AppShell.tsx`
- `src/components/CoordinatorReviewPanel.tsx`
- `src/screens/LoginScreen.tsx`
- `src/screens/DashboardScreen.tsx`
- `src/screens/PlannerWizardScreen.tsx`
- `src/screens/PlanEditorScreen.tsx`
- `src/screens/EvaluationCreatorScreen.tsx`
- `src/screens/EvaluationViewerScreen.tsx`
- `src/screens/MaterialAdapterScreen.tsx`
- `src/screens/LibraryScreen.tsx`
- `src/screens/CoordinationScreen.tsx`
- `src/screens/SystemStatesScreen.tsx`

## Issues Resolved

| Área | Hallazgo detectado | Corrección aplicada |
| --- | --- | --- |
| Privacidad / PII de estudiantes | Faltaba bloqueo sistemático de DNI/NIE, correos, teléfonos y etiquetas clínicas o de expedientes estudiantiles en entradas, archivos subidos y salidas de Gemini. | Se creó `src/utils/piiValidation.ts` y se integró en `lessonPlanValidation.ts`, `evaluationValidation.ts`, `materialAdaptationValidation.ts`, `server.ts` (`/api/materials/extract-file`, `/api/plans/refine`, `/api/evaluations/refine`) y formularios/revisiones en cliente. |
| Autenticación y verificación en API | `requireFirebaseAuth` aceptaba tokens sin comprobar verificación de correo cuando `emailVerified` era `false`, y no validaba estrictamente el formato base64 en carga de archivos. | `server.ts` ahora rechaza cuentas con `emailVerified === false` (`401`), valida formato base64 estricto (`400`) y valida las acciones/estructuras en `/api/plans/refine` y `/api/evaluations/refine` con `hasOwnProperty` y reintentos transitorios. |
| Aislamiento de sesión y caché local | `localStorage` persistía datos aun sin sesión activa e incluía correos en `managedUsers`, con riesgo de fugas entre sesiones compartidas. | `AulaNexoContext.tsx` ahora solo escribe caché cuando `isAuthenticated` es verdadero, omite `email` de `managedUsers` en caché local y limpia `localStorage` + restablece el estado por defecto al cerrar sesión o detectar usuario nulo. |
| Edición con IA en servidor vs mock | `PlanEditorScreen.tsx` usaba un refinamiento simulado local en lugar de invocar `/api/plans/refine`. | Se eliminó la simulación local y se conectó `handleRefine` a `POST /api/plans/refine` con token Bearer de Firebase y bloqueo contra doble envío. |
| Datos de prueba y métricas ficticias | `DashboardScreen.tsx` y `CoordinationScreen.tsx` sumaban desplazamientos arbitrarios (`12 +`, `307 +`, `94 % adopción`) y `initialData.ts` contenía redacción clínica (`casos clínicos`) y una discrepancia de título. | Se reemplazaron los desplazamientos ficticios por conteos reales derivados del estado vivo, se corrigieron textos a `casos prácticos` y lenguaje neutro, y se unificó el título del recurso en biblioteca. |
| Validación de formularios y envíos duplicados | Varios formularios y acciones (login, asistentes, editores, adaptador, panel de revisión y coordinación) permitían envíos repetidos rápidos o saltos de paso sin validar. | Se añadieron bloqueos con `useRef` (`submitLockRef`, `runLockRef`, `savingLockRef`, `actionLockRef`), validación por paso en `PlannerWizardScreen`, validación de borradores antes de guardar/enviar y tolerancia al escribir `numPreguntas` en `EvaluationCreatorScreen`. |
| Confirmación antes de archivar o desactivar | Faltaba confirmación en archivado de evaluaciones/materiales adaptados y en desactivación/archivado/cambio de rol en `CoordinationScreen`. | Se añadieron diálogos `alertdialog` con confirmación explícita para archivar evaluaciones y materiales, y para desactivar reglas, documentos, cursos, asignaturas, usuarios o plantillas y cambiar roles en `CoordinationScreen`. |
| Estados vacíos, accesibilidad y responsive | Faltaban estados vacíos en secciones de `DashboardScreen` y `CoordinationScreen`, faltaba renderizar `errorNotice` en `CoordinatorReviewPanel`, y faltaban atributos ARIA (`aria-modal`, `aria-labelledby`, `aria-controls`, `aria-hidden="true"`, cierre con `Escape`) y truncado móvil en `AppShell`. | Se añadieron estados vacíos claros, alertas `role="alert"` visibles, soporte de teclado (`Escape`) y atributos ARIA completos en modales, pestañas y tablas editables, además de ajuste flexible en la barra inferior móvil. |

## Safeguards Verified

| Salvaguarda | Estado | Evidencia / Comportamiento |
| --- | --- | --- |
| Clave de Gemini API en servidor | Verificado | `GEMINI_API_KEY` solo se lee en `server.ts`; ningún archivo bajo `src/` importa `@google/genai` ni accede a la clave. |
| Protección de rutas y roles (RBAC) | Verificado | `App.tsx` y `rbac.ts` restringen rutas y acciones por rol (`docente`, `coordinador`, `administrador`), mostrando login en sesión cerrada y `AccessDeniedScreen` ante acceso no autorizado. |
| Flujo de revisión humana obligatoria | Verificado | Todas las planificaciones, evaluaciones y materiales generados pasan a `Pendiente de revisión` y las reglas institucionales mantienen aviso explícito de que no constituyen asesoría legal. |
| Prevención de duplicados en historial | Verificado | `submitPlanForReview`, `submitEvaluationForReview` y `submitAdaptationForReview` aceptan el borrador editado y registran una sola instantánea de versión y escritura. |

## PoC Verification

Las siguientes comprobaciones se ejecutan después de finalizar las modificaciones de código:

1. Validación unitaria mediante `npx tsx -e` sobre `validateLessonPlanInput`, `validateEvaluationInput`, `validateMaterialAdaptationInput` y `detectSensitiveStudentPii` confirmando rechazo de DNI/NIE, correos, teléfonos y expedientes estudiantiles, y aceptación de entradas pedagógicas válidas.
2. Compilación de producción y análisis estático (`compile_applet` y `lint_applet`) sin errores de TypeScript ni de ESLint.
3. Reinicio del servidor de desarrollo (`server.ts`) y verificación HTTP contra `http://localhost:3000`:
   - `GET /api/health` responde `200 OK`.
   - `POST /api/plans/refine` sin token Bearer responde `401 Unauthorized`.
   - `POST /api/evaluations/refine` sin token Bearer responde `401 Unauthorized`.
