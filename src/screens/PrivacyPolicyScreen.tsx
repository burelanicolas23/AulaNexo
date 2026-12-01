import React, { useState } from 'react';
import { AppShell } from '../components/AppShell';
import { CookiePreferencesModal } from '../components/CookiePreferencesModal';
import { useAulaNexo } from '../context/AulaNexoContext';

export const PrivacyPolicyScreen: React.FC = () => {
  const { isAuthenticated, effectiveRole, activeInstitution, navigate } = useAulaNexo();
  const [cookieModalOpen, setCookieModalOpen] = useState(false);

  const institutionName = activeInstitution?.nombre || 'Colegio San Marcos';
  const institutionCity = activeInstitution?.ciudad || 'Madrid';

  const policyContent = (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
      <header className="flex flex-col gap-2 border-b border-light-outline-variant/60 pb-5">
        {!isAuthenticated && (
          <div className="mb-2">
            <button
              type="button"
              onClick={() => navigate('login')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                arrow_back
              </span>
              <span>Volver al acceso institucional</span>
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              shield_lock
            </span>
            <span>Privacidad, cookies y protección de datos</span>
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            Última actualización: 1 de diciembre de 2026
          </span>
        </div>
        <h1 className="font-headline text-headline-lg text-light-on-surface">
          Política de privacidad y cookies de AulaNexo
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
          AulaNexo es una plataforma de asistencia para docentes que permite crear planificaciones, evaluaciones, rúbricas y adaptaciones de materiales educativos.
        </p>
      </header>

      <div className="flex flex-col gap-4">
        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">
            Responsable del tratamiento
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-body text-body-md">
            <div className="p-3 rounded bg-light-surface-container-low/60 border border-light-outline-variant/40">
              <dt className="font-label text-label-sm text-light-on-surface-variant">Responsable</dt>
              <dd className="text-light-on-surface mt-0.5">
                {institutionName} (Entidad educativa titular · Entorno piloto AulaNexo)
              </dd>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low/60 border border-light-outline-variant/40">
              <dt className="font-label text-label-sm text-light-on-surface-variant">Domicilio</dt>
              <dd className="text-light-on-surface mt-0.5">
                Calle de Alcalá 142, 28009 {institutionCity}, España (domicilio institucional de muestra)
              </dd>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low/60 border border-light-outline-variant/40">
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Correo de privacidad
              </dt>
              <dd className="text-light-on-surface mt-0.5 font-mono text-mono-sm">
                privacidad@colegiosanmarcos.edu.es
              </dd>
            </div>
            <div className="p-3 rounded bg-light-surface-container-low/60 border border-light-outline-variant/40">
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Delegado o responsable de protección de datos
              </dt>
              <dd className="text-light-on-surface mt-0.5 font-mono text-mono-sm">
                dpd@colegiosanmarcos.edu.es
              </dd>
            </div>
          </dl>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">
            Datos que podemos tratar
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Podemos tratar datos de cuenta y autenticación, como nombre, correo institucional, rol y centro educativo; datos de uso de la plataforma; materiales cargados por docentes; planificaciones, evaluaciones, comentarios y versiones; y registros técnicos necesarios para seguridad y funcionamiento.
          </p>
          <div className="p-3.5 rounded bg-warning-container/70 border border-warning/30 text-on-warning-container font-body text-body-sm">
            No se deben introducir nombres, diagnósticos, información médica, datos familiares, imágenes, calificaciones identificables u otros datos sensibles de estudiantes, salvo que la institución lo haya autorizado y cuente con la base jurídica correspondiente.
          </div>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">Finalidades</h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Los datos se utilizan para:
          </p>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 font-body text-body-md text-light-on-surface-variant">
            <li>Prestar y mantener el servicio.</li>
            <li>Gestionar usuarios, roles y permisos.</li>
            <li>Crear, guardar y revisar materiales educativos.</li>
            <li>Aplicar reglas y plantillas institucionales.</li>
            <li>Mantener un historial de versiones.</li>
            <li>Proteger la plataforma y prevenir abusos.</li>
            <li>Atender solicitudes de soporte.</li>
            <li>Cumplir obligaciones legales aplicables.</li>
          </ul>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">
            Uso de inteligencia artificial
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            AulaNexo puede utilizar servicios de inteligencia artificial para generar borradores de planificaciones, evaluaciones o adaptaciones.
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            El contenido generado puede contener errores, sesgos u omisiones. Todo resultado debe ser revisado y validado por un docente antes de utilizarse con estudiantes.
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            AulaNexo no toma decisiones automáticas sobre admisión, calificaciones, promoción, sanciones, necesidades educativas o trayectoria académica de estudiantes.
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Los materiales enviados a servicios de IA solo podrán procesarse conforme a las instrucciones de la institución y a los contratos aplicables. No deberán utilizarse para entrenar modelos con fines propios del proveedor, salvo autorización expresa y legalmente válida.
          </p>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">
            Proveedores y transferencias
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Podemos utilizar proveedores tecnológicos de alojamiento, autenticación, almacenamiento y procesamiento de IA. Estos proveedores solo podrán acceder a los datos necesarios para prestar el servicio y deberán cumplir las obligaciones contractuales y de seguridad correspondientes.
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Cuando existan transferencias internacionales, se informarán las garantías aplicables.
          </p>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">Conservación</h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Conservaremos los datos mientras la cuenta o el servicio estén activos y durante el plazo necesario para cumplir obligaciones legales, resolver conflictos y mantener la seguridad. Los archivos y materiales podrán eliminarse según la política de conservación configurada por la institución.
          </p>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">Derechos</h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Las personas podrán solicitar acceso, rectificación, actualización, eliminación, oposición, limitación o información sobre el uso de sus datos, según la legislación aplicable.
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Las solicitudes deben enviarse a{' '}
            <span className="font-mono text-mono-sm text-light-on-surface">
              privacidad@colegiosanmarcos.edu.es
            </span>
            .
          </p>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">Seguridad</h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Aplicamos controles de acceso por rol, cifrado durante la transmisión, protección de sesiones, registro de actividades, copias de seguridad y medidas para limitar accesos no autorizados.
          </p>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Ningún sistema es completamente infalible. Si se detecta un incidente de seguridad, se aplicarán los procedimientos de notificación exigidos por la legislación correspondiente.
          </p>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">Menores</h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            La plataforma está destinada principalmente a personal autorizado de instituciones educativas. No se deben crear cuentas de estudiantes ni cargar datos identificables de menores sin autorización institucional y las garantías legales correspondientes.
          </p>
        </section>

        <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 sm:p-6 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-light-on-surface">Contacto</h2>
          <ul className="flex flex-col gap-1.5 font-body text-body-md text-light-on-surface-variant">
            <li>
              Para consultas sobre privacidad:{' '}
              <span className="font-mono text-mono-sm text-light-on-surface">
                privacidad@colegiosanmarcos.edu.es
              </span>
              .
            </li>
            <li>
              Para reportar un problema de seguridad:{' '}
              <span className="font-mono text-mono-sm text-light-on-surface">
                seguridad@colegiosanmarcos.edu.es
              </span>
              .
            </li>
          </ul>
        </section>

        <section
          id="politica-cookies"
          className="bg-light-surface-container-lowest rounded-md border border-light-primary/40 shadow-sm p-5 sm:p-6 flex flex-col gap-4 scroll-mt-6"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span className="font-mono text-mono-sm text-light-on-surface-variant block mb-1">
                Última actualización: 1 de diciembre de 2026
              </span>
              <h2 className="font-title text-title-md text-light-on-surface">
                Política de cookies de AulaNexo
              </h2>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
              Sin seguimiento de terceros
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            AulaNexo utiliza cookies y tecnologías similares para permitir el inicio de sesión, mantener la seguridad de la cuenta y recordar determinadas preferencias.
          </p>

          <div className="flex flex-col gap-3">
            <div>
              <h3 className="font-label text-label-lg text-light-on-surface">
                Cookies necesarias
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty mt-1">
                Estas cookies son indispensables para que la plataforma funcione. Permiten mantener la sesión, verificar solicitudes y aplicar medidas de seguridad. No se utilizan para publicidad ni para elaborar perfiles comerciales.
              </p>
            </div>

            <div>
              <h3 className="font-label text-label-lg text-light-on-surface">
                Cookies de preferencias
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty mt-1">
                Estas cookies recuerdan opciones como idioma, visualización o preferencias de la interfaz. Pueden rechazarse, aunque algunas preferencias podrían no conservarse.
              </p>
            </div>

            <div>
              <h3 className="font-label text-label-lg text-light-on-surface">
                Cookies analíticas y de terceros
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty mt-1">
                Actualmente no utilizamos cookies analíticas, publicitarias ni de seguimiento de terceros.
              </p>
            </div>

            <div>
              <h3 className="font-label text-label-lg text-light-on-surface">
                Gestión del consentimiento
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty mt-1">
                Cuando se incorporen cookies no esenciales, la persona usuaria podrá aceptarlas, rechazarlas o configurar sus preferencias. Rechazar las cookies no esenciales debe ser tan sencillo como aceptarlas.
              </p>
            </div>

            <div>
              <h3 className="font-label text-label-lg text-light-on-surface">
                Revocación
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty mt-1">
                La persona usuaria puede cambiar su elección en cualquier momento desde “Preferencias de cookies” en el pie de página.
              </p>
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => setCookieModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-primary hover:bg-light-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    tune
                  </span>
                  <span>Preferencias de cookies</span>
                </button>
              </div>
            </div>

            <div>
              <h3 className="font-label text-label-lg text-light-on-surface">
                Más información
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty mt-1">
                Para conocer el tratamiento general de datos personales, consultar la{' '}
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="text-light-primary font-label text-label-md hover:underline"
                >
                  Política de privacidad
                </button>
                .
              </p>
            </div>

            <p className="font-body text-body-md text-light-on-surface-variant">
              <strong className="text-light-on-surface">Contacto:</strong>{' '}
              <span className="font-mono text-mono-sm text-light-on-surface">
                privacidad@colegiosanmarcos.edu.es
              </span>
            </p>
          </div>

          <div className="p-4 rounded bg-light-surface-container-low/70 border border-light-outline-variant/60 flex flex-col gap-2">
            <h3 className="font-label text-label-md text-light-on-surface">
              Estándar técnico para cookies de sesión
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 font-body text-body-sm">
              <div className="p-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant/50">
                <span className="font-mono text-mono-sm text-light-primary font-semibold block">
                  HttpOnly
                </span>
                <span className="text-light-on-surface-variant">
                  Impide el acceso a la cookie de sesión desde scripts del navegador.
                </span>
              </div>
              <div className="p-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant/50">
                <span className="font-mono text-mono-sm text-light-primary font-semibold block">
                  Secure
                </span>
                <span className="text-light-on-surface-variant">
                  Transmisión exclusiva mediante conexiones cifradas HTTPS.
                </span>
              </div>
              <div className="p-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant/50">
                <span className="font-mono text-mono-sm text-light-primary font-semibold block">
                  SameSite=Lax o Strict
                </span>
                <span className="text-light-on-surface-variant">
                  Limita el envío entre sitios externos para reforzar la protección CSRF.
                </span>
              </div>
              <div className="p-2.5 rounded bg-light-surface-container-lowest border border-light-outline-variant/50">
                <span className="font-mono text-mono-sm text-light-primary font-semibold block">
                  Vencimiento limitado
                </span>
                <span className="text-light-on-surface-variant">
                  Caducidad acotada al ciclo de sesión institucional activa.
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {!isAuthenticated && (
        <footer className="pt-4 border-t border-light-outline-variant/60 flex flex-wrap items-center justify-between gap-3 text-body-sm text-light-on-surface-variant">
          <span>Colegio San Marcos · AulaNexo</span>
          <button
            type="button"
            onClick={() => setCookieModalOpen(true)}
            className="font-label text-label-sm text-light-primary hover:underline"
          >
            Preferencias de cookies
          </button>
        </footer>
      )}

      <CookiePreferencesModal open={cookieModalOpen} onClose={() => setCookieModalOpen(false)} />
    </div>
  );

  if (isAuthenticated) {
    return (
      <AppShell
        mobileTitle="Política de privacidad"
        mobileBackTo={effectiveRole === 'docente' ? 'dashboard' : 'coordination'}
      >
        {policyContent}
      </AppShell>
    );
  }

  return (
    <main className="min-h-screen bg-light-surface text-light-on-surface">
      {policyContent}
    </main>
  );
};
