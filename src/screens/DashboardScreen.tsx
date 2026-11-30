import React from 'react';
import { AppShell } from '../components/AppShell';
import { StatusBadge } from '../components/StatusBadge';
import { useAulaNexo } from '../context/AulaNexoContext';
import {
  isPendingReviewStatus,
  isReturnedForChangesStatus,
} from '../utils/reviewWorkflow';

export const DashboardScreen: React.FC = () => {
  const {
    user,
    effectiveRole,
    plans,
    evaluations,
    adaptations,
    upcomingClasses,
    library,
    notices,
    visibleNotifications,
    unreadNotificationsCount,
    markNotificationRead,
    markAllNotificationsRead,
    openNotification,
    navigate,
    openLibraryItem,
  } = useAulaNexo();

  const totalPlans = plans.length;
  const approvedPlans = plans.filter((p) => p.estado === 'Aprobado').length;
  const pendingEvals = evaluations.filter(
    (e) => e.estado !== 'Aprobado' && e.estado !== 'Archivado'
  ).length;
  const toReviewCount =
    plans.filter((p) => isPendingReviewStatus(p.estado)).length +
    evaluations.filter((e) => isPendingReviewStatus(e.estado)).length +
    adaptations.filter((a) => isPendingReviewStatus(a.estado)).length;
  const adaptedCount = adaptations.length;

  const returnedForTeacher = [
    ...plans
      .filter(
        (p) =>
          isReturnedForChangesStatus(p.estado) &&
          (p.ownerUid ? p.ownerUid === user.uid : p.autor === user.name)
      )
      .map((p) => ({
        id: p.id,
        tipo: 'Planificación' as const,
        titulo: p.titulo,
        flaggedCount: p.seccionesPorCorregir?.length ?? 0,
        comment: p.reviewComment,
        onOpen: () => navigate('plan-editor', { planId: p.id }),
      })),
    ...evaluations
      .filter(
        (e) =>
          isReturnedForChangesStatus(e.estado) &&
          (e.ownerUid ? e.ownerUid === user.uid : e.autor === user.name)
      )
      .map((e) => ({
        id: e.id,
        tipo: 'Evaluación' as const,
        titulo: e.titulo,
        flaggedCount: e.seccionesPorCorregir?.length ?? 0,
        comment: e.reviewComment,
        onOpen: () => navigate('evaluation-viewer', { evalId: e.id }),
      })),
    ...adaptations
      .filter(
        (a) =>
          isReturnedForChangesStatus(a.estado) &&
          (a.ownerUid ? a.ownerUid === user.uid : a.autor === user.name)
      )
      .map((a) => ({
        id: a.id,
        tipo: 'Material adaptado' as const,
        titulo: a.titulo,
        flaggedCount: a.seccionesPorCorregir?.length ?? 0,
        comment: a.reviewComment,
        onOpen: () => navigate('material-adapter', { adaptationId: a.id }),
      })),
  ];

  const recentItems = library.slice(0, 3);

  const getNoticeIcon = (tipo: 'warning' | 'info' | 'success') => {
    if (tipo === 'warning') return { icon: 'warning', color: 'text-warning', role: 'alert' as const };
    if (tipo === 'info') return { icon: 'info', color: 'text-info', role: 'status' as const };
    return { icon: 'verified', color: 'text-success', role: 'status' as const };
  };

  const getTypeIcon = (tipo: string) => {
    if (tipo === 'Planificación') return { icon: 'description', color: 'text-light-primary' };
    if (tipo === 'Evaluación') return { icon: 'quiz', color: 'text-light-secondary' };
    return { icon: 'tune', color: 'text-info' };
  };

  return (
    <AppShell mobileTitle="AulaNexo">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        {/* Encabezado de bienvenida */}
        <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Hola, {user.name}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Jueves, 26 de noviembre de 2026 · Trimestre 1 · Normativa LOMLOE activa
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('library')}
            className="inline-flex items-center gap-1.5 font-label text-label-md text-light-primary hover:underline self-start sm:self-auto"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">folder_shared</span>
            <span>Ir a la biblioteca institucional</span>
          </button>
        </header>

        {/* Alerta destacada si el docente tiene materiales devueltos para cambios */}
        {effectiveRole === 'docente' && returnedForTeacher.length > 0 && (
          <section
            aria-label="Materiales devueltos para cambios"
            className="rounded-md border border-error/40 bg-error-container/50 p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-on-error-container">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  assignment_return
                </span>
                <h2 className="font-title text-title-md">
                  Materiales devueltos para cambios ({returnedForTeacher.length})
                </h2>
              </div>
              <span className="font-body text-body-sm text-on-error-container">
                Revisa las secciones marcadas por Coordinación antes de reenviar.
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {returnedForTeacher.map((item) => (
                <div
                  key={item.id}
                  className="rounded bg-light-surface-container-lowest border border-error/30 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-label text-label-md text-light-on-surface truncate">
                      {item.tipo}: {item.titulo}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      {item.flaggedCount > 0
                        ? `${item.flaggedCount} ${
                            item.flaggedCount === 1 ? 'sección marcada' : 'secciones marcadas'
                          }`
                        : 'Con observaciones de Coordinación'}
                      {item.comment ? ` · ${item.comment}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={item.onOpen}
                    className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm shrink-0 hover:bg-light-tertiary"
                  >
                    Corregir
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Acciones principales inmediatas (3 columnas adaptadas al rol) */}
        {effectiveRole === 'docente' ? (
          <section aria-label="Acciones principales" className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <button
              type="button"
              onClick={() => navigate('planner-wizard')}
              className="text-left h-full rounded-md bg-light-primary text-light-on-primary shadow-sm p-5 flex items-start gap-4 hover:bg-light-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors"
            >
              <span className="w-10 h-10 rounded bg-light-on-primary/15 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">edit_document</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg">Nueva planificación</h2>
                <p className="font-body text-body-sm text-light-on-primary/85">
                  Genera una sesión paso a paso conforme al currículo.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('evaluation-creator')}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-sm p-5 flex items-start gap-4 hover:border-light-primary hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors"
            >
              <span className="w-10 h-10 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">assignment_add</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface">Crear evaluación</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Diseña pruebas con clave docente y rúbrica.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('material-adapter')}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-sm p-5 flex items-start gap-4 hover:border-light-primary hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors"
            >
              <span className="w-10 h-10 rounded bg-info-container text-on-info-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">tune</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface">Adaptar material</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Simplifica textos o adapta para dificultades de lectura.
                </p>
              </div>
            </button>
          </section>
        ) : effectiveRole === 'coordinador' ? (
          <section aria-label="Acciones de coordinación" className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <button
              type="button"
              onClick={() => navigate('coordination')}
              className="text-left h-full rounded-md bg-light-secondary text-light-on-secondary shadow-sm p-5 flex items-start gap-4 hover:opacity-95 transition-opacity"
            >
              <span className="w-10 h-10 rounded bg-light-on-secondary/15 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">rate_review</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg">Revisar materiales</h2>
                <p className="font-body text-body-sm text-light-on-secondary/85">
                  Aprueba, devuelve o comenta entregas del profesorado.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('library')}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-sm p-5 flex items-start gap-4 hover:border-light-primary hover:shadow-md transition-colors"
            >
              <span className="w-10 h-10 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">folder_shared</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface">Biblioteca del centro</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Consulta planificaciones y pruebas aprobadas.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('system-states')}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-sm p-5 flex items-start gap-4 hover:border-light-primary hover:shadow-md transition-colors"
            >
              <span className="w-10 h-10 rounded bg-info-container text-on-info-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">verified_user</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface">Estados y permisos</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Verifica sesión y control de acceso por rol.
                </p>
              </div>
            </button>
          </section>
        ) : (
          <section aria-label="Acciones de administración" className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            <button
              type="button"
              onClick={() => navigate('coordination', { anchor: 'usuarios' })}
              className="text-left h-full rounded-md bg-light-primary text-light-on-primary shadow-sm p-5 flex items-start gap-4 hover:bg-light-tertiary transition-colors"
            >
              <span className="w-10 h-10 rounded bg-light-on-primary/15 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">manage_accounts</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg">Gestionar usuarios</h2>
                <p className="font-body text-body-sm text-light-on-primary/85">
                  Asigna roles de docente, coordinador y administrador.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('coordination', { anchor: 'cursos-admin' })}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-sm p-5 flex items-start gap-4 hover:border-light-primary hover:shadow-md transition-colors"
            >
              <span className="w-10 h-10 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">groups</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface">Gestionar cursos</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Administra etapas, cursos y grupos del centro.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate('coordination', { anchor: 'configuracion' })}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface shadow-sm p-5 flex items-start gap-4 hover:border-light-primary hover:shadow-md transition-colors"
            >
              <span className="w-10 h-10 rounded bg-info-container text-on-info-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">settings</span>
              </span>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-title text-title-lg text-light-on-surface">Plantillas y reglas</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Configura requisitos LOMLOE, DUA y plantillas oficiales.
                </p>
              </div>
            </button>
          </section>
        )}

        {/* Barra compacta de métricas de un vistazo */}
        <section
          aria-label="Resumen de actividad"
          className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-light-outline-variant/50"
        >
          <div className="p-4 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="font-label text-label-md text-light-on-surface-variant block">Planificaciones creadas</span>
              <span className="font-headline text-headline-md text-light-on-surface tabular-nums">{totalPlans}</span>
            </div>
            <span className="font-label text-label-sm text-on-success-container bg-success-container px-2 py-0.5 rounded-full shrink-0">
              {approvedPlans} aprobadas
            </span>
          </div>
          <div className="p-4 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="font-label text-label-md text-light-on-surface-variant block">Evaluaciones pendientes</span>
              <span className="font-headline text-headline-md text-light-on-surface tabular-nums">{pendingEvals}</span>
            </div>
            <span className="font-label text-label-sm text-on-warning-container bg-warning-container px-2 py-0.5 rounded-full shrink-0">
              {toReviewCount} por revisar
            </span>
          </div>
          <div className="p-4 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="font-label text-label-md text-light-on-surface-variant block">Materiales adaptados</span>
              <span className="font-headline text-headline-md text-light-on-surface tabular-nums">{adaptedCount}</span>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant shrink-0">Este trimestre</span>
          </div>
          <div className="p-4 flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <span className="font-label text-label-md text-light-on-surface-variant block">Clases próximas</span>
              <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                {upcomingClasses.length}
              </span>
            </div>
            <span className="font-label text-label-sm text-light-on-surface-variant shrink-0">Hoy y mañana</span>
          </div>
        </section>

        {/* Columna doble: Clases próximas + Avisos y Actividad reciente */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Clases próximas y Actividad reciente (2 cols) */}
          <div className="xl:col-span-2 flex flex-col gap-6">
            <section
              id="cursos"
              className="scroll-mt-6 bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-6 flex flex-col gap-3"
            >
              <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/40">
                <h2 className="font-title text-title-lg text-light-on-surface">Clases próximas</h2>
                <button
                  type="button"
                  onClick={() => navigate('planner-wizard')}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Preparar sesión
                </button>
              </header>
              {upcomingClasses.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant py-3">
                  No hay clases próximas programadas para hoy o mañana.
                </p>
              ) : (
                <div className="divide-y divide-light-outline-variant/40">
                  {upcomingClasses.map((cls) => (
                    <div key={cls.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono text-mono-sm px-2.5 py-1 rounded tabular-nums shrink-0 ${
                            cls.esHoraActual
                              ? 'text-light-primary bg-light-primary-container'
                              : 'text-light-on-surface-variant bg-light-surface-container-low'
                          }`}
                        >
                          {cls.horario}
                        </span>
                        <div className="min-w-0">
                          <p className="font-title text-title-md text-light-on-surface truncate">{cls.cursoYAsignatura}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant truncate">{cls.tema}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(cls.targetScreen, {
                            planId: cls.targetScreen === 'plan-editor' ? cls.linkedId : undefined,
                            evalId: cls.targetScreen === 'evaluation-viewer' ? cls.linkedId : undefined,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-md self-start sm:self-center shrink-0 transition-opacity hover:opacity-90 ${
                          cls.estadoTipo === 'success'
                            ? 'bg-success-container text-on-success-container'
                            : cls.estadoTipo === 'warning'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant/60'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          {cls.estadoTipo === 'success'
                            ? 'check_circle'
                            : cls.estadoTipo === 'warning'
                            ? 'schedule'
                            : 'edit_note'}
                        </span>
                        <span>{cls.estadoEtiqueta}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Actividad reciente */}
            <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-6 flex flex-col gap-3">
              <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/40">
                <h2 className="font-title text-title-lg text-light-on-surface">Actividad reciente</h2>
                <button
                  type="button"
                  onClick={() => navigate('library')}
                  className="font-label text-label-md text-light-primary hover:underline"
                >
                  Ver todo
                </button>
              </header>
              {recentItems.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant py-3">
                  Aún no hay recursos recientes registrados en la biblioteca.
                </p>
              ) : (
                <div className="divide-y divide-light-outline-variant/40">
                  {recentItems.map((item) => {
                    const iconMeta = getTypeIcon(item.tipo);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openLibraryItem(item)}
                        className="w-full text-left py-3 flex items-center justify-between gap-3 hover:bg-light-surface-container-low/50 rounded px-2 -mx-2 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`material-symbols-outlined text-[20px] shrink-0 ${iconMeta.color}`} aria-hidden="true">
                            {iconMeta.icon}
                          </span>
                          <div className="min-w-0">
                            <p className="font-body text-body-md text-light-on-surface truncate">
                              {item.tipo}: {item.titulo} ({item.curso})
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              Actualizado · {item.actualizado}
                            </p>
                          </div>
                        </div>
                        <StatusBadge status={item.estado} />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Notificaciones de revisión y avisos institucionales (1 col) */}
          <div className="flex flex-col gap-6">
            <section
              aria-label="Notificaciones de revisión"
              className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-6 flex flex-col gap-3"
            >
              <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/40">
                <div className="flex items-center gap-2">
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    Notificaciones de revisión
                  </h2>
                  {unreadNotificationsCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-light-error text-light-on-error font-label text-label-sm tabular-nums">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </div>
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    Marcar todas
                  </button>
                )}
              </header>
              {visibleNotifications.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant py-2">
                  No tienes notificaciones de aprobación o devolución pendientes.
                </p>
              ) : (
                <div className="divide-y divide-light-outline-variant/40">
                  {visibleNotifications.slice(0, 4).map((notif) => (
                    <div
                      key={notif.id}
                      className={`py-3 flex flex-col gap-2 rounded px-2 -mx-2 ${
                        !notif.leida ? 'bg-light-primary-container/25' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <StatusBadge status={notif.newStatus} />
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">
                          {notif.createdAtLabel}
                        </span>
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface">
                        {notif.message}
                      </p>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openNotification(notif)}
                          className="font-label text-label-sm text-light-primary hover:underline"
                        >
                          Abrir material
                        </button>
                        {!notif.leida && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(notif.id)}
                            className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                          >
                            Marcar leída
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <aside
              aria-label="Avisos institucionales"
              className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-6 flex flex-col gap-3"
            >
              <header className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/40">
                <h2 className="font-title text-title-lg text-light-on-surface">Avisos institucionales</h2>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-md tabular-nums">
                  {notices.length}
                </span>
              </header>
              {notices.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant py-2">
                  No hay avisos institucionales activos en este momento.
                </p>
              ) : (
                <div className="divide-y divide-light-outline-variant/40">
                  {notices.map((n) => {
                    const meta = getNoticeIcon(n.tipo);
                    return (
                      <div key={n.id} role={meta.role} className="py-3 flex items-start gap-2.5">
                        <span className={`material-symbols-outlined text-[18px] shrink-0 mt-0.5 ${meta.color}`} aria-hidden="true">
                          {meta.icon}
                        </span>
                        <div className="flex flex-col gap-0.5">
                          <p className="font-label text-label-md text-light-on-surface">{n.titulo}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">{n.descripcion}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
