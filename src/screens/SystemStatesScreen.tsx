import React, { useRef, useState } from 'react';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../auth/rbac';
import { AppShell } from '../components/AppShell';
import { StatusBadge } from '../components/StatusBadge';
import { useAulaNexo } from '../context/AulaNexoContext';
import { INSTITUTIONAL_WORKFLOW_STATES } from '../utils/reviewWorkflow';

const WORKFLOW_STATE_DESCRIPTIONS: Record<string, string> = {
  Borrador: 'Material en edición privada del docente antes de su envío a Coordinación.',
  'Pendiente de revisión': 'Enviado a Coordinación Académica; bloquea publicación hasta validación humana.',
  'Devuelto para cambios':
    'Devuelto al docente con comentarios y secciones marcadas para corregir; genera notificación.',
  Aprobado: 'Validado y publicado en la Biblioteca Institucional; genera notificación al docente.',
  Archivado: 'Registro histórico retirado de la circulación activa sin perder trazabilidad.',
};

export const SystemStatesScreen: React.FC = () => {
  const { navigate, user, effectiveRole, isAuthenticated, logout } = useAulaNexo();
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [deletedNotice, setDeletedNotice] = useState(false);

  return (
    <AppShell mobileTitle="Ayuda y estados" mobileBackTo={effectiveRole === 'docente' ? 'dashboard' : 'coordination'}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Estados del sistema, sesión y control de acceso
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Referencia de estados de autenticación (sesión iniciada, sesión cerrada, acceso no autorizado) y del flujo de revisión institucional.
          </p>
        </header>

        {/* Estados de autenticación y control de acceso */}
        <section aria-label="Estados de sesión y acceso" className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          <article className="bg-light-surface-container-lowest rounded-md border border-success/40 shadow-sm p-5 flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-2">
              <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                <span>Sesión iniciada</span>
              </span>
              <h2 className="font-title text-title-md text-light-on-surface">
                {isAuthenticated ? `${user.name} (${ROLE_LABELS[effectiveRole]})` : 'Usuario verificado'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {ROLE_DESCRIPTIONS[effectiveRole]}
              </p>
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant truncate">
              {user.email}
            </span>
          </article>

          <article className="bg-light-surface-container-lowest rounded-md border border-warning/40 shadow-sm p-5 flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-2">
              <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">lock_person</span>
                <span>Sesión cerrada</span>
              </span>
              <h2 className="font-title text-title-md text-light-on-surface">Cierre de sesión seguro</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Al cerrar sesión, cualquier intento de abrir rutas protegidas solicita autenticación institucional.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="self-start font-label text-label-md text-light-primary hover:underline"
            >
              Probar estado sesión cerrada
            </button>
          </article>

          <article className="bg-light-surface-container-lowest rounded-md border border-light-error/40 shadow-sm p-5 flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-2">
              <span className="self-start inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">gpp_maybe</span>
                <span>Acceso no autorizado</span>
              </span>
              <h2 className="font-title text-title-md text-light-on-surface">Protección de rutas por rol</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Las rutas administrativas, de coordinación o de creación docente bloquean el acceso a roles sin permiso.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                effectiveRole === 'docente'
                  ? navigate('coordination', { anchor: 'configuracion' })
                  : effectiveRole === 'coordinador'
                  ? navigate('coordination', { anchor: 'usuarios' })
                  : navigate('planner-wizard')
              }
              className="self-start font-label text-label-md text-light-error hover:underline"
            >
              Probar ruta protegida para otro rol
            </button>
          </article>
        </section>

        {/* Estados del flujo de revisión institucional */}
        <section
          aria-label="Estados del flujo de revisión institucional"
          className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col gap-4"
        >
          <header className="flex flex-col gap-1">
            <h2 className="font-title text-title-lg text-light-on-surface">
              Flujo de revisión institucional
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Ciclo de vida oficial de planificaciones, evaluaciones, rúbricas y materiales adaptados.
            </p>
          </header>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {INSTITUTIONAL_WORKFLOW_STATES.map((st) => (
              <article
                key={st}
                className="rounded border border-light-outline-variant/60 bg-light-surface-container-low/40 p-3.5 flex flex-col gap-2"
              >
                <div className="self-start">
                  <StatusBadge status={st} />
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {WORKFLOW_STATE_DESCRIPTIONS[st] || ''}
                </p>
              </article>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Estado vacío */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-8 flex flex-col items-center justify-center text-center gap-3">
            <span className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">folder_off</span>
            </span>
            <h2 className="font-title text-title-lg text-light-on-surface">
              Aún no hay planificaciones en este curso
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-sm">
              Crea tu primera secuencia didáctica guiada por las normas curriculares del Colegio San Marcos.
            </p>
            <button
              type="button"
              onClick={() => navigate(effectiveRole === 'docente' ? 'planner-wizard' : 'library')}
              className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              <span>{effectiveRole === 'docente' ? 'Crear primera planificación' : 'Explorar biblioteca'}</span>
            </button>
          </section>

          {/* Estado de carga */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-8 flex flex-col justify-center gap-4">
            <div className="flex items-center gap-3">
              <span className="material-symbols-outlined text-[24px] text-light-primary animate-spin" aria-hidden="true">
                progress_activity
              </span>
              <div>
                <h2 className="font-title text-title-md text-light-on-surface">
                  Analizando las normas institucionales...
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Comprobando competencias clave, criterios de evaluación y formato oficial.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 animate-pulse">
              <div className="h-4 bg-light-surface-container rounded w-3/4"></div>
              <div className="h-4 bg-light-surface-container rounded w-full"></div>
              <div className="h-4 bg-light-surface-container rounded w-5/6"></div>
            </div>
          </section>

          {/* Estado de éxito */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col justify-between gap-4">
            <div
              role="status"
              className="flex items-start gap-3 p-4 rounded-md bg-success-container border border-success/30 text-on-success-container"
            >
              <span className="material-symbols-outlined text-[22px] shrink-0 mt-0.5" aria-hidden="true">
                verified
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-title-md">Planificación enviada a revisión</h2>
                <p className="font-body text-body-sm">
                  Coordinación Académica ha recibido «Ecosistemas y cadenas tróficas» con el 100 % de los campos obligatorios completos.
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => navigate('library')}
                className="font-label text-label-md text-light-primary hover:underline"
              >
                Ver en biblioteca institucional
              </button>
            </div>
          </section>

          {/* Estado de error */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col justify-between gap-4">
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-md bg-light-error-container border border-light-error/30 text-light-on-error-container"
            >
              <span className="material-symbols-outlined text-[22px] shrink-0 mt-0.5" aria-hidden="true">error</span>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-title-md">No se pudo leer el archivo adjunto</h2>
                <p className="font-body text-body-sm">
                  El documento PDF supera los 15 MB o está protegido con contraseña. Sube un archivo desbloqueado o pega el texto directamente.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => navigate('material-adapter')}
                className="px-3.5 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
              >
                Intentar de nuevo
              </button>
            </div>
          </section>
        </div>

        {/* Diálogo de confirmación antes de eliminar o archivar */}
        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">
              Confirmación previa antes de eliminar o archivar
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Todas las acciones destructivas muestran un diálogo modal accesible antes de ejecutarse.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDeletedNotice(false);
              deleteDialogRef.current?.showModal();
            }}
            className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90 self-start sm:self-auto"
          >
            Probar diálogo de confirmación
          </button>
        </section>

        {deletedNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2.5 p-3.5 rounded-md bg-success-container border border-success/30 text-on-success-container"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">check_circle</span>
              <span className="font-body text-body-md">
                Confirmación ejecutada: el borrador de prueba fue eliminado de forma segura.
              </span>
            </div>
            <button type="button" onClick={() => setDeletedNotice(false)} aria-label="Cerrar aviso">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        )}
      </div>

      <dialog
        ref={deleteDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="states-delete-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <header className="flex items-start gap-3 mb-4">
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">delete_forever</span>
          </span>
          <div>
            <h2 id="states-delete-title" className="font-title text-title-lg text-light-on-surface">
              ¿Eliminar este borrador permanentemente?
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Esta acción no se puede deshacer. Si prefieres conservarlo en el historial, selecciona «Archivar».
            </p>
          </div>
        </header>
        <footer className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => deleteDialogRef.current?.close()}
            className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              deleteDialogRef.current?.close();
              setDeletedNotice(true);
            }}
            className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg"
          >
            Sí, eliminar
          </button>
        </footer>
      </dialog>
    </AppShell>
  );
};
