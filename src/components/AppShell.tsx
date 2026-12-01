import React from 'react';
import { getDefaultScreenForRole, getNavForRole, ROLE_LABELS } from '../auth/rbac';
import { CookiePreferencesModal } from './CookiePreferencesModal';
import { useAulaNexo } from '../context/AulaNexoContext';
import { ScreenId, UserRole } from '../types';

interface AppShellProps {
  children: React.ReactNode;
  mobileTitle?: string;
  mobileBackTo?: ScreenId;
}

export const AppShell: React.FC<AppShellProps> = ({ children, mobileTitle, mobileBackTo }) => {
  const {
    currentScreen,
    activeSectionAnchor,
    navigate,
    user,
    isDemoSession,
    effectiveRole,
    setRolePreview,
    logout,
    visibleNotifications,
    unreadNotificationsCount,
    markNotificationRead,
    markAllNotificationsRead,
    openNotification,
  } = useAulaNexo();
  const [notifOpen, setNotifOpen] = React.useState(false);
  const [cookieModalOpen, setCookieModalOpen] = React.useState(false);

  React.useEffect(() => {
    if (!notifOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notifOpen]);

  const navItems = getNavForRole(effectiveRole);
  const primaryNav = navItems.filter((item) => item.section === 'primary');
  const secondaryNav = navItems.filter((item) => item.section === 'secondary');
  const mobileNav = navItems.slice(0, 5);

  const isNavActive = (item: (typeof navItems)[number]) => {
    if (item.screen === 'dashboard') {
      if (item.anchor === 'cursos') {
        return currentScreen === 'dashboard' && activeSectionAnchor === 'cursos';
      }
      return currentScreen === 'dashboard' && activeSectionAnchor !== 'cursos';
    }
    if (item.screen === 'planner-wizard') {
      return currentScreen === 'planner-wizard' || currentScreen === 'plan-editor';
    }
    if (item.screen === 'evaluation-creator') {
      return currentScreen === 'evaluation-creator' || currentScreen === 'evaluation-viewer';
    }
    if (item.screen === 'coordination') {
      if (item.anchor) {
        return currentScreen === 'coordination' && activeSectionAnchor === item.anchor;
      }
      return currentScreen === 'coordination' && !activeSectionAnchor;
    }
    return currentScreen === item.screen;
  };

  const navItemClass = (active: boolean) =>
    active
      ? 'w-full text-left flex items-center gap-3 px-3 py-2 rounded bg-light-primary-container text-light-on-primary-container font-label text-label-lg transition-colors'
      : 'w-full text-left flex items-center gap-3 px-3 py-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface font-label text-label-lg transition-colors';

  const mobileNavClass = (active: boolean) =>
    active
      ? 'flex-1 min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-light-primary'
      : 'flex-1 min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-light-on-surface-variant';

  const roleBadgeClass =
    effectiveRole === 'administrador'
      ? 'bg-light-primary-container text-light-on-primary-container'
      : effectiveRole === 'coordinador'
      ? 'bg-light-secondary-container text-light-on-secondary-container'
      : 'bg-info-container text-on-info-container';

  const homeTarget = getDefaultScreenForRole(effectiveRole);

  const handleRolePreviewSwitch = (nextRole: UserRole) => {
    setRolePreview(nextRole);
    const dest = getDefaultScreenForRole(nextRole);
    navigate(dest.screen, { anchor: dest.anchor });
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface text-light-on-surface">
      {/* Barra lateral fija (Escritorio) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:shrink-0 bg-light-surface-container-lowest border-r border-light-outline-variant/60 min-h-screen justify-between p-4 sticky top-0 h-screen overflow-y-auto">
        <div className="flex flex-col gap-5">
          <button
            type="button"
            onClick={() => navigate(homeTarget.screen, { anchor: homeTarget.anchor })}
            className="flex items-center gap-2.5 px-2 py-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <div className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">school</span>
            </div>
            <div>
              <span className="font-title text-title-lg text-light-on-surface block leading-none">AulaNexo</span>
              <span className="font-label text-label-sm text-light-on-surface-variant block mt-0.5">
                Colegio San Marcos
              </span>
            </div>
          </button>

          {/* Indicador de estado: Sesión iniciada + Rol */}
          <div className="px-2.5 py-2 rounded-md bg-light-surface-container-low border border-light-outline-variant/50 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-label text-label-sm text-on-success-container">
                <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                <span>{isDemoSession ? 'Modo demostración' : 'Sesión iniciada'}</span>
              </span>
              <span className={`px-2 py-0.5 rounded-full font-label text-label-sm ${roleBadgeClass}`}>
                {ROLE_LABELS[effectiveRole]}
              </span>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant truncate" title={user.email}>
              {user.email}
            </p>
          </div>

          <button
            type="button"
            aria-expanded={notifOpen}
            aria-controls="notif-drawer"
            onClick={() => setNotifOpen((o) => !o)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded bg-light-surface-container-low/70 hover:bg-light-surface-container text-light-on-surface border border-light-outline-variant/60 font-label text-label-md transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                notifications
              </span>
              <span>Notificaciones</span>
            </span>
            {unreadNotificationsCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
                {unreadNotificationsCount}
              </span>
            ) : (
              <span className="font-mono text-mono-sm text-light-on-surface-variant">
                {visibleNotifications.length}
              </span>
            )}
          </button>

          <nav aria-label="Navegación principal" className="flex flex-col gap-1">
            {primaryNav.map((item) => {
              const active = isNavActive(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.screen, { anchor: item.anchor })}
                  aria-current={active ? 'page' : undefined}
                  className={navItemClass(active)}
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {secondaryNav.length > 0 && (
            <div className="pt-4 border-t border-light-outline-variant/60 flex flex-col gap-1">
              {secondaryNav.map((item) => {
                const active = isNavActive(item);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.screen, { anchor: item.anchor })}
                    aria-current={active ? 'page' : undefined}
                    className={navItemClass(active)}
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Perfil + Selector de vista de rol (Demo o Administrador) */}
        <div className="pt-4 border-t border-light-outline-variant/60 flex flex-col gap-3">
          {(isDemoSession || user.role === 'administrador') && (
            <div className="px-2 py-2 rounded bg-light-surface-container-low/70 border border-light-outline-variant/50 flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {isDemoSession ? 'Cambiar rol de demostración' : 'Comprobar navegación por rol'}
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(['docente', 'coordinador', 'administrador'] as UserRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleRolePreviewSwitch(r)}
                    className={`px-1.5 py-1 rounded font-label text-label-sm transition-colors ${
                      effectiveRole === r
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant/60 hover:text-light-on-surface'
                    }`}
                  >
                    {r === 'administrador' ? 'Admin' : r === 'coordinador' ? 'Coord.' : 'Docente'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 px-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center font-label text-label-md shrink-0 ${
                  effectiveRole === 'coordinador'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-primary text-light-on-primary'
                }`}
              >
                {user.initials}
              </div>
              <div className="min-w-0">
                <p className="font-label text-label-md text-light-on-surface truncate">{user.name}</p>
                <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                  {ROLE_LABELS[effectiveRole]}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">logout</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCookieModalOpen(true)}
            className="px-2 text-left font-label text-label-sm text-light-on-surface-variant hover:text-light-primary hover:underline"
          >
            Preferencias de cookies
          </button>
        </div>
      </aside>

      {/* Cabecera móvil / tableta */}
      <header className="lg:hidden bg-light-surface-container-lowest border-b border-light-outline-variant/60 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          {mobileBackTo ? (
            <button
              type="button"
              onClick={() => navigate(mobileBackTo)}
              aria-label="Volver"
              className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">arrow_back</span>
            </button>
          ) : (
            <div className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">school</span>
            </div>
          )}
          <span className="font-title text-title-md text-light-on-surface truncate">
            {mobileTitle || 'AulaNexo'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('privacy')}
            aria-label="Privacidad y cookies"
            title="Privacidad y cookies"
            className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">shield_lock</span>
          </button>
          <button
            type="button"
            aria-expanded={notifOpen}
            aria-controls="notif-drawer"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Notificaciones"
            className="relative p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">notifications</span>
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-light-primary text-light-on-primary font-label text-[10px] leading-4 text-center">
                {unreadNotificationsCount}
              </span>
            )}
          </button>
          {isDemoSession || user.role === 'administrador' ? (
            <select
              aria-label="Cambiar rol activo"
              value={effectiveRole}
              onChange={(e) => handleRolePreviewSwitch(e.target.value as UserRole)}
              className={`px-2 py-1 rounded-full font-label text-label-sm border border-light-outline-variant/60 ${roleBadgeClass}`}
            >
              <option value="docente">Docente</option>
              <option value="coordinador">Coordinador</option>
              <option value="administrador">Administrador</option>
            </select>
          ) : (
            <span className={`px-2 py-0.5 rounded-full font-label text-label-sm ${roleBadgeClass}`}>
              {ROLE_LABELS[effectiveRole]}
            </span>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Cerrar sesión"
            className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
          </button>
        </div>
      </header>

      {/* Panel lateral de notificaciones de revisión */}
      {notifOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setNotifOpen(false)}
            className="no-print fixed inset-0 z-40 bg-light-inverse-surface/35"
          />
          <div
            id="notif-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notif-drawer-title"
            className="no-print fixed inset-y-0 right-0 z-50 w-full max-w-md bg-light-surface-container-lowest border-l border-light-outline-variant shadow-xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-light-outline-variant/60 flex items-center justify-between gap-2">
              <div>
                <h2 id="notif-drawer-title" className="font-title text-title-md text-light-on-surface">
                  Notificaciones de revisión
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {unreadNotificationsCount > 0
                    ? `${unreadNotificationsCount} sin leer`
                    : 'Todas las notificaciones al día'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="px-2.5 py-1 rounded bg-light-surface-container-low text-light-primary font-label text-label-sm hover:bg-light-surface-container"
                  >
                    Marcar todas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Cerrar notificaciones"
                  className="p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
                </button>
              </div>
            </div>
          <div className="flex-1 overflow-y-auto divide-y divide-light-outline-variant/40">
            {visibleNotifications.length === 0 ? (
              <div className="p-6 text-center font-body text-body-md text-light-on-surface-variant">
                Aún no tienes notificaciones sobre aprobaciones o devoluciones.
              </div>
            ) : (
              visibleNotifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex flex-col gap-2 ${
                    n.leida ? 'bg-light-surface-container-lowest' : 'bg-light-primary-container/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm ${
                        n.decision === 'aprobado'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                        {n.decision === 'aprobado' ? 'check_circle' : 'assignment_return'}
                      </span>
                      <span>{n.newStatus}</span>
                    </span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      {n.createdAtLabel}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface">{n.message}</p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        openNotification(n);
                      }}
                      className="font-label text-label-md text-light-primary hover:underline"
                    >
                      Abrir material
                    </button>
                    {!n.leida && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                      >
                        Marcar leída
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
          </div>
        </>
      )}

      {/* Contenido principal */}
      <main className="flex-1 min-w-0 pb-24 lg:pb-10">{children}</main>

      {/* Barra inferior móvil adaptada al rol */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 bg-light-surface-container-lowest border-t border-light-outline-variant/80 px-1.5 py-1.5 flex items-center justify-around z-40"
      >
        {mobileNav.map((item) => {
          const active = isNavActive(item);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.screen, { anchor: item.anchor })}
              aria-current={active ? 'page' : undefined}
              className={mobileNavClass(active)}
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{item.icon}</span>
              <span className="font-label text-label-sm truncate max-w-[68px] text-center">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      <CookiePreferencesModal open={cookieModalOpen} onClose={() => setCookieModalOpen(false)} />
    </div>
  );
};
