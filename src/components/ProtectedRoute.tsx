import React from 'react';
import { checkRouteAccess, getDefaultScreenForRole, ROLE_LABELS } from '../auth/rbac';
import { useAulaNexo } from '../context/AulaNexoContext';
import { AppShell } from './AppShell';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    authStatus,
    isAuthenticated,
    currentScreen,
    activeSectionAnchor,
    effectiveRole,
    user,
    navigate,
    loginWithGoogle,
    logout,
  } = useAulaNexo();

  if (authStatus === 'loading') {
    return (
      <main className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center p-6">
        <section
          role="status"
          className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/60 shadow-sm p-8 max-w-md w-full flex flex-col items-center text-center gap-4"
        >
          <span className="material-symbols-outlined text-[32px] text-light-primary animate-spin" aria-hidden="true">
            progress_activity
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="font-title text-title-lg text-light-on-surface">
              Verificando sesión institucional...
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Comprobando identidad y permisos asignados en AulaNexo.
            </p>
          </div>
        </section>
      </main>
    );
  }

  // Estado: Sesión cerrada al intentar acceder a una ruta protegida
  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center px-4 py-10">
        <section className="max-w-md w-full bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/70 shadow-sm p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">lock_person</span>
              <span>Sesión cerrada</span>
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant">Ruta protegida</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-headline-sm text-light-on-surface">
              Inicia sesión para continuar
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Esta sección de AulaNexo requiere una sesión institucional activa para validar tu rol y proteger los datos del centro.
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void loginWithGoogle()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">verified_user</span>
              <span>Iniciar sesión con Google (SSO)</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
            >
              <span>Ir a la pantalla de acceso</span>
            </button>
          </div>
        </section>
      </main>
    );
  }

  // Cuenta desactivada por administración
  if (!user.active) {
    return (
      <main className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center px-4 py-10">
        <section
          role="alert"
          className="max-w-md w-full bg-light-surface-container-lowest rounded-lg border border-light-error/40 shadow-sm p-6 sm:p-8 flex flex-col gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">block</span>
            </span>
            <div>
              <h1 className="font-title text-title-lg text-light-on-surface">Cuenta institucional desactivada</h1>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                Tu acceso ha sido suspendido temporalmente por el Administrador del centro.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="self-end px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
          >
            Cerrar sesión
          </button>
        </section>
      </main>
    );
  }

  // Estado: Acceso no autorizado según rol
  const access = checkRouteAccess(effectiveRole, currentScreen, activeSectionAnchor);
  if (!access.allowed) {
    const fallback = getDefaultScreenForRole(effectiveRole);
    return (
      <AppShell mobileTitle="Acceso no autorizado">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <section
            role="alert"
            className="bg-light-surface-container-lowest rounded-lg border border-light-error/40 shadow-sm p-6 sm:p-8 flex flex-col gap-5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-md">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">gpp_maybe</span>
                <span>Acceso no autorizado · 403</span>
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Rol actual: <strong className="text-light-on-surface">{ROLE_LABELS[effectiveRole]}</strong>
              </span>
            </div>

            <div className="flex items-start gap-4">
              <span className="w-12 h-12 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">lock</span>
              </span>
              <div className="flex flex-col gap-1.5">
                <h1 className="font-headline text-headline-sm text-light-on-surface">
                  No tienes permisos para acceder a esta ruta
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">{access.reason}</p>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Roles autorizados:{' '}
                  <strong className="text-light-on-surface">
                    {access.requiredRoles.map((r) => ROLE_LABELS[r]).join(', ')}
                  </strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-light-outline-variant/40">
              <button
                type="button"
                onClick={() => navigate('system-states')}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
              >
                Ver permisos y estados
              </button>
              <button
                type="button"
                onClick={() => navigate(fallback.screen, { anchor: fallback.anchor })}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
                <span>Volver a mi panel ({ROLE_LABELS[effectiveRole]})</span>
              </button>
            </div>
          </section>
        </div>
      </AppShell>
    );
  }

  return <>{children}</>;
};
