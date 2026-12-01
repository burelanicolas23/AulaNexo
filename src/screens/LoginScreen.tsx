import React, { useRef, useState } from 'react';
import {
  CookiePreferencesModal,
  readCookieConsent,
  saveCookieConsent,
} from '../components/CookiePreferencesModal';
import { useAulaNexo } from '../context/AulaNexoContext';
import { ADMIN_PROFILE, COORDINATOR_PROFILE, TEACHER_PROFILE } from '../data/initialData';
import { UserRole } from '../types';

export const LoginScreen: React.FC = () => {
  const {
    loginWithGoogle,
    enterDemoRole,
    authStatus,
    lastLogoutNotice,
    authError,
    clearAuthError,
    isAuthenticated,
    user,
    effectiveRole,
    navigate,
    logout,
  } = useAulaNexo();
  const [signingIn, setSigningIn] = useState(false);
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverError, setRecoverError] = useState<string | null>(null);
  const [recoverSent, setRecoverSent] = useState(false);
  const [cookieDecided, setCookieDecided] = useState<boolean>(() => readCookieConsent().decided);
  const [cookieModalOpen, setCookieModalOpen] = useState(false);
  const loginLockRef = useRef(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const handleCookieChoice = (acceptPreferences: boolean) => {
    saveCookieConsent(acceptPreferences);
    setCookieDecided(true);
  };

  const handleGoogleLogin = async () => {
    if (loginLockRef.current) return;
    loginLockRef.current = true;
    setSigningIn(true);
    try {
      await loginWithGoogle();
    } finally {
      loginLockRef.current = false;
      setSigningIn(false);
    }
  };

  const handleRecoverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = recoverEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setRecoverError('Introduce un correo electrónico institucional válido.');
      return;
    }
    setRecoverError(null);
    setRecoverSent(true);
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 py-10 sm:px-6 lg:px-8 bg-light-surface text-light-on-surface">
      <div className="w-full max-w-md flex flex-col gap-6">
        {/* Identidad institucional */}
        <header className="flex flex-col items-center text-center gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">school</span>
            </div>
            <div className="text-left">
              <span className="font-headline text-headline-sm text-light-on-surface block">AulaNexo</span>
              <span className="font-label text-label-md text-light-on-surface-variant block">
                Colegio San Marcos · Entorno Docente
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-1 mt-1">
            <h1 className="font-headline text-headline-md text-light-on-surface text-balance">
              Acceso institucional
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              Planifica clases, crea evaluaciones y gestiona el currículo con acceso verificado por rol.
            </p>
          </div>
        </header>

        {/* Tarjeta de inicio de sesión */}
        <section className="bg-light-surface-container-lowest rounded-lg border border-light-outline-variant/60 shadow-sm p-6 sm:p-8 flex flex-col gap-5">
          {/* Estado de sesión actual */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded bg-light-surface-container-low border border-light-outline-variant/50">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">account_balance</span>
              </span>
              <span className="font-label text-label-md text-light-on-surface truncate">
                Colegio San Marcos · Control RBAC
              </span>
            </div>
            {isAuthenticated ? (
              <span className="font-label text-label-sm text-on-success-container bg-success-container px-2 py-0.5 rounded-full shrink-0">
                Sesión iniciada
              </span>
            ) : (
              <span className="font-label text-label-sm text-on-warning-container bg-warning-container px-2 py-0.5 rounded-full shrink-0">
                Sesión cerrada
              </span>
            )}
          </div>

          {lastLogoutNotice && !isAuthenticated && (
            <div
              role="status"
              className="flex items-center gap-2.5 p-3 rounded-md bg-info-container text-on-info-container font-body text-body-sm"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">logout</span>
              <span>Has cerrado sesión correctamente. Inicia sesión de nuevo para continuar.</span>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2.5 p-3 rounded-md bg-light-error-container text-light-on-error-container font-body text-body-sm"
            >
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">error</span>
                <span>{authError}</span>
              </div>
              <button type="button" onClick={clearAuthError} aria-label="Cerrar aviso">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
              </button>
            </div>
          )}

          {isAuthenticated ? (
            <div className="flex flex-col gap-4">
              <div className="p-4 rounded-md bg-success-container/60 border border-success/30 flex flex-col gap-1">
                <p className="font-title text-title-md text-on-success-container">
                  Sesión activa como {user.name}
                </p>
                <p className="font-body text-body-sm text-on-success-container">
                  {user.email} · Rol asignado: <strong>{effectiveRole}</strong>
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate(effectiveRole === 'docente' ? 'dashboard' : 'coordination')
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary"
                >
                  <span>Entrar al entorno</span>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
                >
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={signingIn || authStatus === 'loading'}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors disabled:opacity-70"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    {signingIn || authStatus === 'loading' ? 'progress_activity' : 'verified_user'}
                  </span>
                  <span>
                    {signingIn
                      ? 'Autenticando cuenta...'
                      : authStatus === 'loading'
                      ? 'Comprobando sesión...'
                      : 'Iniciar sesión con Google (SSO Institucional)'}
                  </span>
                </button>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => dialogRef.current?.showModal()}
                    className="font-label text-label-sm text-light-primary hover:underline"
                  >
                    ¿Problemas con tu cuenta institucional?
                  </button>
                </div>
              </div>

              <div className="border-t border-light-outline-variant/60 pt-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Modo demostración institucional
                  </span>
                  <span className="font-label text-label-sm text-light-primary bg-light-primary-container/60 px-2 py-0.5 rounded-full">
                    Datos ficticios
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Recorre el flujo completo de creación, revisión y aprobación con 3 planificaciones, 2 evaluaciones, 2 materiales adaptados y reglas de muestra.
                </p>
                <div className="flex flex-col gap-2">
                  {(
                    [
                      {
                        role: 'docente' as UserRole,
                        profile: TEACHER_PROFILE,
                        label: 'Entrar como Docente',
                        icon: 'edit_document',
                      },
                      {
                        role: 'coordinador' as UserRole,
                        profile: COORDINATOR_PROFILE,
                        label: 'Entrar como Coordinador',
                        icon: 'rate_review',
                      },
                      {
                        role: 'administrador' as UserRole,
                        profile: ADMIN_PROFILE,
                        label: 'Entrar como Administrador',
                        icon: 'admin_panel_settings',
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => enterDemoRole(item.role)}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded border border-light-outline-variant/80 bg-light-surface-container-low/60 hover:bg-light-surface-container text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            {item.icon}
                          </span>
                        </span>
                        <div className="min-w-0">
                          <p className="font-label text-label-md text-light-on-surface truncate">
                            {item.label} · {item.profile.name}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {item.profile.email}
                          </p>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant shrink-0" aria-hidden="true">
                        arrow_forward
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-light-outline-variant/60 pt-4 flex flex-col gap-2.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Permisos según el rol asignado
                </span>
                <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant">
                  <li className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-[16px] text-info shrink-0 mt-0.5" aria-hidden="true">
                      edit_document
                    </span>
                    <span>
                      <strong className="text-light-on-surface">Docente:</strong> crea y edita sus propios materiales.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-[16px] text-light-secondary shrink-0 mt-0.5" aria-hidden="true">
                      rate_review
                    </span>
                    <span>
                      <strong className="text-light-on-surface">Coordinador:</strong> revisa, aprueba, devuelve y comenta materiales.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-[16px] text-light-primary shrink-0 mt-0.5" aria-hidden="true">
                      admin_panel_settings
                    </span>
                    <span>
                      <strong className="text-light-on-surface">Administrador:</strong> gestiona usuarios, cursos, plantillas y reglas institucionales.
                    </span>
                  </li>
                </ul>
              </div>
            </>
          )}
        </section>

        {/* Aviso de privacidad */}
        <footer className="flex flex-col gap-2 px-2 text-light-on-surface-variant">
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-[16px] text-light-secondary shrink-0 mt-0.5" aria-hidden="true">
              shield_lock
            </span>
            <p className="font-body text-body-sm text-pretty">
              <strong className="font-semibold text-light-on-surface">Privacidad y control de acceso:</strong>{' '}
              Todas las rutas y operaciones están verificadas mediante Firebase Auth y reglas de seguridad por rol.
            </p>
          </div>
          <div className="pl-6 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="font-label text-label-sm text-light-primary hover:underline"
            >
              Política de privacidad
            </button>
            <button
              type="button"
              onClick={() => navigate('privacy', { anchor: 'politica-cookies' })}
              className="font-label text-label-sm text-light-primary hover:underline"
            >
              Política de cookies
            </button>
            <button
              type="button"
              onClick={() => setCookieModalOpen(true)}
              className="font-label text-label-sm text-light-primary hover:underline"
            >
              Preferencias de cookies
            </button>
          </div>
        </footer>

        {!cookieDecided && (
          <aside
            aria-label="Gestión del consentimiento de cookies"
            className="rounded-md border border-light-outline-variant/70 bg-light-surface-container-lowest p-4 shadow-sm flex flex-col gap-3"
          >
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              <strong className="text-light-on-surface">Cookies de AulaNexo:</strong>{' '}
              Usamos cookies necesarias para sesión y seguridad, y opcionalmente cookies de preferencias de interfaz. No usamos cookies analíticas ni publicitarias.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCookieModalOpen(true)}
                className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
              >
                Configurar
              </button>
              <button
                type="button"
                onClick={() => handleCookieChoice(false)}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface hover:bg-light-surface-container"
              >
                Rechazar opcionales
              </button>
              <button
                type="button"
                onClick={() => handleCookieChoice(true)}
                className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-tertiary"
              >
                Aceptar
              </button>
            </div>
          </aside>
        )}
      </div>

      <CookiePreferencesModal
        open={cookieModalOpen}
        onClose={() => setCookieModalOpen(false)}
        onSaved={() => setCookieDecided(true)}
      />

      {/* Modal ayuda de acceso */}
      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="login-help-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <header className="flex items-start justify-between gap-3 mb-3">
          <h2 id="login-help-title" className="font-title text-title-lg text-light-on-surface">
            Soporte de acceso institucional
          </h2>
          <button
            type="button"
            onClick={() => {
              setRecoverSent(false);
              setRecoverError(null);
              dialogRef.current?.close();
            }}
            aria-label="Cerrar diálogo"
            className="p-1 rounded text-light-on-surface-variant hover:bg-light-surface-container-low"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">close</span>
          </button>
        </header>
        <p className="font-body text-body-md text-light-on-surface-variant mb-4">
          Verifica tu correo institucional para obtener las indicaciones de alta o asignación de rol en el centro.
        </p>
        {recoverSent ? (
          <div className="flex flex-col gap-3">
            <div className="p-3.5 rounded-md bg-success-container text-on-success-container font-body text-body-sm flex items-start gap-2">
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
                check_circle
              </span>
              <span>
                Para activar o actualizar el rol de <strong>{recoverEmail.trim()}</strong>, contacta con la Administración TIC del Colegio San Marcos para que registre tu cuenta en la tabla institucional de usuarios.
              </span>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setRecoverSent(false);
                  setRecoverEmail('');
                  dialogRef.current?.close();
                }}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg"
              >
                Entendido
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleRecoverSubmit} noValidate>
            <label className="flex flex-col gap-1.5 mb-3">
              <span className="font-label text-label-md text-light-on-surface">Correo institucional</span>
              <input
                type="email"
                required
                value={recoverEmail}
                onChange={(e) => {
                  setRecoverEmail(e.target.value);
                  if (recoverError) setRecoverError(null);
                }}
                placeholder="nombre.apellido@colegiosanmarcos.edu.es"
                className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md"
              />
            </label>
            {recoverError && (
              <p role="alert" className="font-body text-body-sm text-light-error mb-3">
                {recoverError}
              </p>
            )}
            <footer className="flex items-center justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => {
                  setRecoverError(null);
                  dialogRef.current?.close();
                }}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
              >
                Ver indicaciones
              </button>
            </footer>
          </form>
        )}
      </dialog>
    </main>
  );
};
