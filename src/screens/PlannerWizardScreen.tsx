import React, { useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAulaNexo } from '../context/AulaNexoContext';
import { auth } from '../firebase';
import { LessonPlan } from '../types';
import {
  buildActiveRulesSnapshot,
  evaluateLessonPlanCompliance,
  INSTITUTIONAL_RULES_DISCLAIMER,
} from '../utils/institutionalRulesCompliance';
import {
  validateGeneratedLessonPlanOutput,
  validateLessonPlanInput,
} from '../utils/lessonPlanValidation';
import { scanTextsForStudentPii } from '../utils/piiValidation';

export const PlannerWizardScreen: React.FC = () => {
  const {
    user,
    courses,
    subjects,
    institutionalRules,
    rulesConfig,
    templates,
    referenceDocuments,
    addGeneratedPlan,
    navigate,
  } = useAulaNexo();
  const [step, setStep] = useState(1);

  const activeCourses = courses.filter((c) => c.active);
  const activeSubjects = subjects.filter((s) => s.active);

  const [curso, setCurso] = useState(activeCourses[0]?.nombre || '2.º ESO');
  const [asignatura, setAsignatura] = useState(activeSubjects[0]?.nombre || 'Biología y Geología');
  const [nivelEstudiantes, setNivelEstudiantes] = useState(
    'ESO · Nivel heterogéneo (refuerzo lector y ampliación)'
  );
  const [duracion, setDuracion] = useState('55 minutos (1 sesión)');

  const [objetivos, setObjetivos] = useState(
    '1. Identificar los componentes bióticos y abióticos de un ecosistema terrestre.\n2. Analizar el flujo de energía y las relaciones tróficas entre productores, consumidores y descomponedores.'
  );
  const [competencias, setCompetencias] = useState('');

  const [tema, setTema] = useState('Ecosistemas y cadenas tróficas');
  const [conocimientosPrevios, setConocimientosPrevios] = useState(
    'Niveles de organización de los seres vivos y función de nutrición'
  );
  const [perfilGrupo, setPerfilGrupo] = useState(
    'Grupo de 26 estudiantes. Incluye apoyo en lectura fácil y reto de ampliación.'
  );

  const [metodologia, setMetodologia] = useState('Aprendizaje cooperativo e indagación guiada');
  const [recursos, setRecursos] = useState('Pizarra digital, tarjetas impresas, cuaderno');
  const [incluirTicketSalida, setIncluirTicketSalida] = useState(true);
  const [incluirTarea, setIncluirTarea] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const submitLockRef = useRef(false);

  const snapshot = useMemo(
    () =>
      buildActiveRulesSnapshot({
        institutionalRules,
        rulesConfig,
        templates,
        referenceDocuments,
        target: 'planificacion',
      }),
    [institutionalRules, rulesConfig, templates, referenceDocuments]
  );

  const [excludedRuleIds, setExcludedRuleIds] = useState<string[]>([]);

  const selectedRuleEntries = useMemo(
    () => snapshot.reglasActivas.filter((r) => !excludedRuleIds.includes(r.id)),
    [snapshot.reglasActivas, excludedRuleIds]
  );

  const effectiveRules = useMemo(
    () => selectedRuleEntries.map((r) => `${r.nombre}: ${r.descripcion}`),
    [selectedRuleEntries]
  );

  const toggleRuleSelection = (ruleId: string) => {
    setExcludedRuleIds((prev) =>
      prev.includes(ruleId) ? prev.filter((id) => id !== ruleId) : [...prev, ruleId]
    );
  };

  const steps = [
    { num: 1, label: 'Contexto' },
    { num: 2, label: 'Objetivos' },
    { num: 3, label: 'Tema y grupo' },
    { num: 4, label: 'Metodología' },
    { num: 5, label: 'Generar' },
  ];

  const goToStep = (targetStep: number) => {
    if (isGenerating) return;
    if (targetStep > step) {
      if (step <= 2 && targetStep > 2) {
        if (objetivos.trim().length < 5) {
          setErrorMsg('Indica al menos un objetivo de aprendizaje claro antes de continuar.');
          return;
        }
        const pii = scanTextsForStudentPii([objetivos, competencias]);
        if (pii) {
          setErrorMsg(pii);
          return;
        }
      }
      if (step <= 3 && targetStep > 3) {
        if (tema.trim().length < 3) {
          setErrorMsg('Indica el tema principal de la sesión antes de continuar.');
          return;
        }
        const pii = scanTextsForStudentPii([tema, conocimientosPrevios, perfilGrupo]);
        if (pii) {
          setErrorMsg(pii);
          return;
        }
      }
      if (step <= 4 && targetStep > 4) {
        const pii = scanTextsForStudentPii([metodologia, recursos]);
        if (pii) {
          setErrorMsg(pii);
          return;
        }
      }
    }
    setErrorMsg(null);
    setErrorDetails([]);
    setStep(targetStep);
  };

  const handleGenerate = async () => {
    if (submitLockRef.current || isGenerating) return;
    setErrorMsg(null);
    setErrorDetails([]);

    const composedNivelEstudiantes = perfilGrupo.trim()
      ? `${nivelEstudiantes} (${perfilGrupo.trim()})`
      : nivelEstudiantes;

    const activeTemplateCode =
      snapshot.plantillaActiva?.codigo || rulesConfig.plantillaActiva || 'Estándar del centro';

    const inputPayload = {
      curso,
      asignatura,
      tema,
      duracion,
      objetivoAprendizaje: objetivos,
      nivelEstudiantes: composedNivelEstudiantes,
      metodologia,
      reglasInstitucionales: effectiveRules,
      camposObligatorios: snapshot.camposObligatorios,
      formatoInstitucional: snapshot.formatoActivo || undefined,
      documentosReferencia: snapshot.documentosReferencia.map((d) => ({
        titulo: d.titulo,
        curso: d.curso,
        resumen: d.resumen,
      })),
      competenciasOpcionales: competencias,
      conocimientosPrevios,
      recursos,
      plantilla: activeTemplateCode,
      incluirTicketSalida,
      incluirTarea,
    };

    const clientCheck = validateLessonPlanInput(inputPayload);
    if (!clientCheck.valid) {
      setErrorMsg(clientCheck.error);
      return;
    }

    submitLockRef.current = true;
    setIsGenerating(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setErrorMsg(
          'Tu sesión institucional no está activa. Vuelve a iniciar sesión para generar la planificación.'
        );
        return;
      }

      const response = await fetch('/api/gemini/lesson-plan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(clientCheck.data),
      });

      let data: {
        plan?: unknown;
        error?: string;
        missingFields?: string[];
        invalidFields?: string[];
      } | null = null;

      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        const details: string[] = [];
        if (Array.isArray(data?.missingFields) && data.missingFields.length > 0) {
          details.push(`Campos faltantes: ${data.missingFields.join(', ')}`);
        }
        if (Array.isArray(data?.invalidFields) && data.invalidFields.length > 0) {
          details.push(`Campos incompletos: ${data.invalidFields.join(', ')}`);
        }
        setErrorDetails(details);
        setErrorMsg(
          data?.error ||
            'No se pudo generar la planificación con Gemini. Tus parámetros se conservan para que puedas reintentar.'
        );
        setIsGenerating(false);
        return;
      }

      const outputValidation = validateGeneratedLessonPlanOutput(data?.plan);
      if (!outputValidation.valid) {
        const details: string[] = [];
        if (outputValidation.missingFields.length > 0) {
          details.push(`Campos faltantes: ${outputValidation.missingFields.join(', ')}`);
        }
        if (outputValidation.invalidFields.length > 0) {
          details.push(`Campos incompletos: ${outputValidation.invalidFields.join(', ')}`);
        }
        setErrorDetails(details);
        setErrorMsg(outputValidation.error);
        setIsGenerating(false);
        return;
      }

      const generated = outputValidation.data;
      const basePlan: LessonPlan = {
        id: `plan-${Date.now()}`,
        institutionId: user.institutionId,
        authorUid: user.uid,
        authorName: user.name,
        ownerUid: user.uid,
        autor: user.name,
        titulo: generated.titulo,
        curso,
        asignatura,
        nivel: nivelEstudiantes,
        plantilla: activeTemplateCode,
        tiempoEstimado: generated.tiempoEstimado,
        objetivos: generated.objetivos,
        competencias: generated.competencias,
        materiales: generated.materiales,
        introduccion: generated.introduccion,
        actividadesPrincipales: generated.actividadesPrincipales,
        actividadesDiferenciadas: generated.actividadesDiferenciadas,
        evaluacion: generated.evaluacion,
        criteriosEvaluacion: generated.criteriosLogro,
        criteriosLogro: generated.criteriosLogro,
        tareas: generated.tareaSeguimiento,
        estado: 'Pendiente de revisión',
        cumplimiento: 100,
        createdAtLabel: 'Hoy',
        actualizado: 'Ahora mismo',
        historialBasico: [
          {
            fecha: 'Hoy',
            autor: user.name,
            accion: `Generada con Gemini y guardada como Pendiente de revisión (${activeTemplateCode})`,
          },
        ],
      };

      const { reglasConsideradas, requisitosRevision } = evaluateLessonPlanCompliance(
        basePlan,
        snapshot,
        effectiveRules
      );
      const newPlan: LessonPlan = {
        ...basePlan,
        reglasConsideradas,
        requisitosRevision,
      };

      addGeneratedPlan(newPlan);
    } catch {
      setErrorMsg(
        'Error de conexión al comunicarse con el servicio de generación. Comprueba tu red e inténtalo de nuevo.'
      );
    } finally {
      submitLockRef.current = false;
      setIsGenerating(false);
    }
  };

  return (
    <AppShell mobileTitle="Asistente de planificación" mobileBackTo="dashboard">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
              Asistente de planificación
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Configura tu clase paso a paso para generar una planificación validada y lista para revisión.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant/60 font-label text-label-md text-light-on-surface-variant self-start sm:self-auto tabular-nums">
            Paso {step} de 5
          </span>
        </header>

        {/* Barra de pasos guiada */}
        <nav
          aria-label="Pasos de planificación"
          className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-4 flex flex-col gap-3"
        >
          <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-3">
            {steps.map((s) => {
              const isCurrent = s.num === step;
              const isDone = s.num < step;
              return (
                <li key={s.num}>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => goToStep(s.num)}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`w-full text-left flex items-center gap-2.5 p-2 rounded transition-colors ${
                      isCurrent
                        ? 'bg-light-primary-container text-light-on-primary-container'
                        : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                    }`}
                  >
                    {isCurrent ? (
                      <span className="w-6 h-6 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-label text-label-sm shrink-0 tabular-nums">
                        {s.num}
                      </span>
                    ) : isDone ? (
                      <span className="w-6 h-6 rounded-full bg-success-container text-on-success-container flex items-center justify-center font-label text-label-sm shrink-0">
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">check</span>
                      </span>
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-light-surface-container text-light-on-surface flex items-center justify-center font-label text-label-sm shrink-0 tabular-nums">
                        {s.num}
                      </span>
                    )}
                    <span className="font-label text-label-md truncate">{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden" aria-hidden="true">
            <div
              className="h-full bg-light-primary rounded-full transition-all duration-300"
              style={{ width: `${step * 20}%` }}
            />
          </div>
        </nav>

        {/* Cuerpo principal */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Formulario multipaso */}
          <section className="xl:col-span-2 bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-6 flex flex-col gap-6">
            {step < 5 && errorMsg && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 p-3.5 rounded-md bg-light-error-container border border-light-error/30 text-light-on-error-container"
              >
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">error</span>
                  <span className="font-body text-body-sm">{errorMsg}</span>
                </div>
                <button type="button" onClick={() => setErrorMsg(null)} aria-label="Cerrar aviso">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
                </button>
              </div>
            )}
            {step === 1 && (
              <div className="flex flex-col gap-5">
                <header className="border-b border-light-outline-variant/40 pb-3">
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    1. Curso, asignatura, nivel de los estudiantes y duración
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Usaremos estos datos para adaptar la profundidad y cargar la plantilla oficial del centro.
                  </p>
                </header>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Curso</span>
                    <select
                      value={curso}
                      onChange={(e) => setCurso(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    >
                      {Array.from(
                        new Set([
                          ...activeCourses.map((c) => c.nombre),
                          '2.º ESO',
                          '3.º ESO A',
                          '1.º Bachillerato',
                          '1.º FP Básica',
                        ])
                      ).map((cName) => (
                        <option key={cName} value={cName}>
                          {cName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Asignatura</span>
                    <select
                      value={asignatura}
                      onChange={(e) => setAsignatura(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    >
                      {Array.from(
                        new Set([
                          ...activeSubjects.map((s) => s.nombre),
                          'Biología y Geología',
                          'Física y Química',
                          'Ciencias Aplicadas',
                          'Matemáticas',
                          'Lengua Castellana y Literatura',
                        ])
                      ).map((sName) => (
                        <option key={sName} value={sName}>
                          {sName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Nivel de los estudiantes</span>
                    <select
                      value={nivelEstudiantes}
                      onChange={(e) => setNivelEstudiantes(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    >
                      <option>ESO · Nivel inicial / apoyo guiado</option>
                      <option>ESO · Nivel heterogéneo (refuerzo lector y ampliación)</option>
                      <option>ESO · Nivel avanzado / profundización</option>
                      <option>Bachillerato · Nivel propedéutico</option>
                      <option>FP Básica · Enfoque práctico y lectura fácil</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Duración</span>
                    <select
                      value={duracion}
                      onChange={(e) => setDuracion(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    >
                      <option>55 minutos (1 sesión)</option>
                      <option>110 minutos (2 sesiones)</option>
                      <option>1 semana (3 sesiones)</option>
                    </select>
                  </label>
                </div>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
                  >
                    <span>Continuar a objetivos</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="flex flex-col gap-5">
                <header className="border-b border-light-outline-variant/40 pb-3">
                  <h2 className="font-title text-title-lg text-light-on-surface">2. Objetivo de aprendizaje</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Indica qué debe lograr el alumnado al finalizar la sesión.
                  </p>
                </header>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">Objetivo de aprendizaje principal</span>
                  <textarea
                    rows={4}
                    value={objetivos}
                    onChange={(e) => setObjetivos(e.target.value)}
                    placeholder="Ej.: 1. Identificar componentes bióticos y abióticos..."
                    className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant/70 focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                  />
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Consejo: redacta 1 a 3 objetivos observables; evita incluir datos personales de estudiantes.
                  </span>
                </label>

                <details className="rounded-md border border-light-outline-variant/70 bg-light-surface-container-low/50 p-3.5">
                  <summary className="cursor-pointer font-label text-label-md text-light-primary select-none flex items-center justify-between gap-2">
                    <span>Opcional: Vincular competencias o criterios específicos</span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Si no lo indicas, los sugerimos según normativa
                    </span>
                  </summary>
                  <div className="pt-3 flex flex-col gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        Descriptores LOMLOE o criterios prioritarios
                      </span>
                      <input
                        type="text"
                        value={competencias}
                        onChange={(e) => setCompetencias(e.target.value)}
                        placeholder="Ej.: STEM2, CPSAA4 · Criterio 3.1 de Biología y Geología"
                        className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-sm placeholder:text-light-on-surface-variant/70"
                      />
                    </label>
                  </div>
                </details>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
                  >
                    <span>Continuar a tema y grupo</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="flex flex-col gap-5">
                <header className="border-b border-light-outline-variant/40 pb-3">
                  <h2 className="font-title text-title-lg text-light-on-surface">3. Tema y perfil del grupo</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Escribe el tema central y detalla necesidades pedagógicas generales (sin datos personales).
                  </p>
                </header>
                <div className="flex flex-col gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Tema de la sesión</span>
                    <input
                      type="text"
                      value={tema}
                      onChange={(e) => setTema(e.target.value)}
                      placeholder="Ej.: Ecosistemas y cadenas tróficas en la península ibérica"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md placeholder:text-light-on-surface-variant/70 focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    />
                  </label>

                  <details className="rounded-md border border-light-outline-variant/70 bg-light-surface-container-low/50 p-3.5" open>
                    <summary className="cursor-pointer font-label text-label-md text-light-primary select-none flex items-center justify-between gap-2">
                      <span>Saberes previos y diversidad en el aula (DUA)</span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Apoyos y ampliación
                      </span>
                    </summary>
                    <div className="pt-3 flex flex-col gap-3">
                      <label className="flex flex-col gap-1.5">
                        <span className="font-label text-label-md text-light-on-surface">
                          Conocimientos previos requeridos
                        </span>
                        <input
                          type="text"
                          value={conocimientosPrevios}
                          onChange={(e) => setConocimientosPrevios(e.target.value)}
                          placeholder="Ej.: Niveles de organización de los seres vivos"
                          className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1.5">
                        <span className="font-label text-label-md text-light-on-surface">
                          Necesidades pedagógicas del grupo (sin datos personales)
                        </span>
                        <textarea
                          rows={2}
                          value={perfilGrupo}
                          onChange={(e) => setPerfilGrupo(e.target.value)}
                          placeholder="Ej.: 26 estudiantes, requiere apoyos visuales de lectura fácil y reto de ampliación."
                          className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-sm"
                        />
                      </label>
                    </div>
                  </details>
                </div>
                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(4)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
                  >
                    <span>Continuar a metodología</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                  </button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="flex flex-col gap-5">
                <header className="border-b border-light-outline-variant/40 pb-3">
                  <h2 className="font-title text-title-lg text-light-on-surface">4. Metodología y recursos del aula</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Elige el enfoque principal y los materiales disponibles en el aula.
                  </p>
                </header>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Metodología</span>
                    <select
                      value={metodologia}
                      onChange={(e) => setMetodologia(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    >
                      <option>Aprendizaje cooperativo e indagación guiada</option>
                      <option>Clase invertida (Flipped Classroom)</option>
                      <option>Aprendizaje basado en problemas (ABP)</option>
                      <option>Explicación dialogada y práctica guiada</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">Recursos disponibles</span>
                    <input
                      type="text"
                      value={recursos}
                      onChange={(e) => setRecursos(e.target.value)}
                      placeholder="Ej.: Proyector, fichas impresas, laboratorio o tabletas"
                      className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
                    />
                  </label>
                </div>

                <details className="rounded-md border border-light-outline-variant/70 bg-light-surface-container-low/50 p-3.5">
                  <summary className="cursor-pointer font-label text-label-md text-light-primary select-none flex items-center justify-between gap-2">
                    <span>Opcional: Tarea de seguimiento y evaluación de cierre</span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">Configuración adicional</span>
                  </summary>
                  <div className="pt-3 flex flex-col gap-2">
                    <label className="flex items-center gap-2.5 font-body text-body-sm text-light-on-surface">
                      <input
                        type="checkbox"
                        checked={incluirTicketSalida}
                        onChange={(e) => setIncluirTicketSalida(e.target.checked)}
                        className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                      />
                      <span>Añadir ticket de salida de 5 minutos en la evaluación de cierre</span>
                    </label>
                    <label className="flex items-center gap-2.5 font-body text-body-sm text-light-on-surface">
                      <input
                        type="checkbox"
                        checked={incluirTarea}
                        onChange={(e) => setIncluirTarea(e.target.checked)}
                        className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                      />
                      <span>Incluir propuesta de tarea de seguimiento para consolidación en casa</span>
                    </label>
                  </div>
                </details>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
                  >
                    Anterior
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(5)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-tertiary"
                  >
                    <span>Revisar y generar</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                  </button>
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="flex flex-col gap-5">
                <header className="border-b border-light-outline-variant/40 pb-3">
                  <h2 className="font-title text-title-lg text-light-on-surface">5. Revisar y generar planificación</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Validaremos los 11 apartados estructurados antes de guardar el resultado como «Pendiente de revisión».
                  </p>
                </header>

                <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant/60 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
                  <div>
                    <span className="font-semibold text-light-on-surface">Curso y asignatura:</span>{' '}
                    <span>{curso} · {asignatura}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-light-on-surface">Duración:</span> <span>{duracion}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-light-on-surface">Tema:</span>{' '}
                    <span>{tema || 'Sin tema especificado'}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-light-on-surface">Nivel de estudiantes:</span>{' '}
                    <span>{nivelEstudiantes}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-light-on-surface">Metodología:</span>{' '}
                    <span>{metodologia}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-light-on-surface">Reglas y criterios activos:</span>{' '}
                    <span>
                      {effectiveRules.length} regla(s) · {snapshot.camposObligatorios.length} campo(s) ·{' '}
                      {snapshot.documentosReferencia.length} doc(s).
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-light-on-surface">Objetivo de aprendizaje:</span>{' '}
                    <span className="text-light-on-surface-variant">{objetivos || 'Sin objetivo definido'}</span>
                  </div>
                  {snapshot.formatoActivo && (
                    <div className="sm:col-span-2">
                      <span className="font-semibold text-light-on-surface">Formato configurado:</span>{' '}
                      <span className="text-light-on-surface-variant">{snapshot.formatoActivo}</span>
                    </div>
                  )}
                </div>

                {isGenerating && (
                  <div
                    role="status"
                    className="rounded-md bg-light-primary-container/50 border border-light-primary/30 p-4 flex items-start gap-3"
                  >
                    <span className="material-symbols-outlined text-[22px] text-light-primary animate-spin shrink-0 mt-0.5" aria-hidden="true">
                      progress_activity
                    </span>
                    <div className="flex flex-col gap-1">
                      <p className="font-title text-title-md text-light-on-surface">
                        Generando planificación estructurada con Gemini...
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Aplicando plantilla {rulesConfig.plantillaActiva}, validando campos obligatorios y normativa del Colegio San Marcos.
                      </p>
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex flex-col gap-3 p-4 rounded-md bg-light-error-container border border-light-error/30 text-light-on-error-container"
                  >
                    <div className="flex items-start gap-3">
                      <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5" aria-hidden="true">error</span>
                      <div className="flex flex-col gap-1">
                        <p className="font-title text-title-md">No se pudo completar o validar la planificación</p>
                        <p className="font-body text-body-sm">{errorMsg}</p>
                        {errorDetails.length > 0 && (
                          <ul className="list-disc list-inside font-body text-body-sm mt-1">
                            {errorDetails.map((d) => (
                              <li key={d}>{d}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={handleGenerate}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-error text-light-on-error font-label text-label-md hover:opacity-90"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
                        <span>Reintentar generación</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setErrorDetails([]);
                          setStep(1);
                        }}
                        className="px-3 py-1.5 rounded border border-light-error/40 font-label text-label-md hover:bg-light-error/10"
                      >
                        Editar parámetros
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setStep(4)}
                    className="px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50"
                  >
                    Anterior
                  </button>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => navigate('plan-editor')}
                      className="px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50"
                    >
                      Abrir último borrador
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={handleGenerate}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 transition-colors disabled:opacity-70"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">edit_document</span>
                      <span>{isGenerating ? 'Generando...' : 'Generar planificación'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Panel lateral compacto: Reglas institucionales configuradas */}
          <aside
            aria-label="Requisitos curriculares institucionales"
            className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/70 shadow-sm p-5 flex flex-col gap-3.5"
          >
            <header className="flex items-center justify-between gap-2 pb-2.5 border-b border-light-outline-variant/40">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">policy</span>
                <h2 className="font-title text-title-md text-light-on-surface">Reglas del centro</h2>
              </div>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-label-sm ${
                  snapshot.summaryLines.length > 0
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {snapshot.summaryLines.length > 0 ? 'Configuradas' : 'Sin reglas activas'}
              </span>
            </header>

            <p className="font-body text-body-sm text-light-on-surface-variant">
              Reglas escritas activas aplicables a planificación:
            </p>

            {snapshot.reglasActivas.length === 0 ? (
              <p className="p-2.5 rounded bg-light-surface-container-low font-body text-body-sm text-light-on-surface-variant">
                No hay reglas escritas activas configuradas por Coordinación en este momento.
              </p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {snapshot.reglasActivas.map((rule) => {
                  const checked = !excludedRuleIds.includes(rule.id);
                  return (
                    <li key={rule.id}>
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isGenerating}
                          onChange={() => toggleRuleSelection(rule.id)}
                          className="mt-1 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                        />
                        <span className="flex flex-col gap-0.5">
                          <span className="font-body text-body-sm text-light-on-surface">
                            <strong>{rule.nombre}:</strong> {rule.descripcion}
                          </span>
                          {rule.requiereRevision && (
                            <span className="font-label text-label-sm text-on-warning-container">
                              Requiere revisión docente
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}

            {snapshot.camposObligatorios.length > 0 && (
              <div className="pt-2 border-t border-light-outline-variant/30 flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">
                  Campos obligatorios ({snapshot.camposObligatorios.length})
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {snapshot.camposObligatorios.join(', ')}
                </p>
              </div>
            )}

            {snapshot.formatoActivo && (
              <div className="pt-2 border-t border-light-outline-variant/30 flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">Formato indicado</span>
                <p className="font-body text-body-sm text-light-on-surface-variant">{snapshot.formatoActivo}</p>
              </div>
            )}

            {snapshot.plantillaActiva && (
              <div className="pt-2 border-t border-light-outline-variant/30 flex items-center gap-2">
                <span className="material-symbols-outlined text-[17px] text-success shrink-0" aria-hidden="true">
                  check_circle
                </span>
                <span className="font-body text-body-sm text-light-on-surface">
                  Plantilla <span className="font-mono text-mono-sm">{snapshot.plantillaActiva.codigo}</span>
                </span>
              </div>
            )}

            {snapshot.documentosReferencia.length > 0 && (
              <div className="pt-2 border-t border-light-outline-variant/30 flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">
                  Documentos de referencia ({snapshot.documentosReferencia.length})
                </span>
                <ul className="flex flex-col gap-1 font-body text-body-sm text-light-on-surface-variant">
                  {snapshot.documentosReferencia.map((d) => (
                    <li key={d.id}>• {d.titulo}</li>
                  ))}
                </ul>
              </div>
            )}

            <p className="pt-2 border-t border-light-outline-variant/40 font-body text-body-sm text-light-on-surface-variant">
              {INSTITUTIONAL_RULES_DISCLAIMER}
            </p>
          </aside>
        </div>
      </div>
    </AppShell>
  );
};

