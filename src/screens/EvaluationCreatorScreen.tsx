import React, { useMemo, useRef, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAulaNexo } from '../context/AulaNexoContext';
import { auth } from '../firebase';
import { Evaluation } from '../types';
import {
  validateEvaluationInput,
  validateGeneratedEvaluationOutput,
} from '../utils/evaluationValidation';
import {
  buildActiveRulesSnapshot,
  evaluateEvaluationCompliance,
  INSTITUTIONAL_RULES_DISCLAIMER,
} from '../utils/institutionalRulesCompliance';

export const EvaluationCreatorScreen: React.FC = () => {
  const {
    user,
    courses,
    subjects,
    institutionalRules,
    rulesConfig,
    templates,
    referenceDocuments,
    addGeneratedEvaluation,
    navigate,
  } = useAulaNexo();
  const activeCourses = courses.filter((c) => c.active);
  const activeSubjects = subjects.filter((s) => s.active);

  const snapshot = useMemo(
    () =>
      buildActiveRulesSnapshot({
        institutionalRules,
        rulesConfig,
        templates,
        referenceDocuments,
        target: 'evaluacion',
      }),
    [institutionalRules, rulesConfig, templates, referenceDocuments]
  );

  const [tipo, setTipo] = useState('Formativa');
  const [asignatura, setAsignatura] = useState(activeSubjects[0]?.nombre || 'Biología y Geología');
  const [curso, setCurso] = useState(activeCourses[0]?.nombre || '2.º ESO');
  const [tema, setTema] = useState('La célula eucariota y sus orgánulos');
  const [dificultad, setDificultad] = useState('Media (Aplicación y análisis)');
  const [numPreguntas, setNumPreguntas] = useState(5);
  const [objetivoAprendizaje, setObjetivoAprendizaje] = useState(
    'Identificar los orgánulos principales de la célula eucariota y relacionar su estructura con su función biológica.'
  );

  const [formatos, setFormatos] = useState<string[]>([
    'Opción múltiple',
    'Respuesta abierta',
    'Verdadero o falso',
  ]);
  const [incluirRubrica, setIncluirRubrica] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const submitLockRef = useRef(false);

  const evalTypes = [
    { value: 'Diagnóstica', desc: 'Explora conocimientos previos al iniciar unidad.' },
    { value: 'Formativa', desc: 'Seguimiento continuo del progreso en el aula.' },
    { value: 'Sumativa', desc: 'Valoración final de trimestre o bloque.' },
    { value: 'Proyecto', desc: 'Evaluación por desempeño y producto final.' },
  ];

  const questionFormats = [
    'Opción múltiple',
    'Respuesta abierta',
    'Verdadero o falso',
    'Actividad práctica',
  ];

  const toggleFormat = (fmt: string) => {
    setErrorMsg(null);
    setFormatos((prev) => (prev.includes(fmt) ? prev.filter((f) => f !== fmt) : [...prev, fmt]));
  };

  const runGeneration = async () => {
    if (submitLockRef.current || isGenerating) return;
    setErrorMsg(null);
    setErrorDetails([]);

    const inputCheck = validateEvaluationInput({
      asignatura,
      curso,
      tema,
      tipoEvaluacion: tipo,
      dificultad,
      cantidadPreguntas: numPreguntas,
      tiposPreguntas: formatos,
      objetivoAprendizaje,
      incluirRubrica,
      reglasInstitucionales: snapshot.reglasActivas.map((r) => `${r.nombre}: ${r.descripcion}`),
      camposObligatorios: snapshot.camposObligatorios,
      formatoInstitucional: snapshot.formatoActivo || undefined,
      documentosReferencia: snapshot.documentosReferencia.map((d) => ({
        titulo: d.titulo,
        curso: d.curso,
        resumen: d.resumen,
      })),
    });

    if (!inputCheck.valid) {
      setErrorMsg(inputCheck.error);
      return;
    }

    submitLockRef.current = true;
    setIsGenerating(true);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setErrorMsg(
          'Tu sesión institucional no está activa. Vuelve a iniciar sesión para generar la evaluación.'
        );
        return;
      }

      const response = await fetch('/api/gemini/evaluation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(inputCheck.data),
      });

      let data: {
        evaluation?: unknown;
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
          details.push(`Secciones faltantes: ${data.missingFields.join(', ')}`);
        }
        if (Array.isArray(data?.invalidFields) && data.invalidFields.length > 0) {
          details.push(`Elementos incompletos: ${data.invalidFields.join(', ')}`);
        }
        setErrorDetails(details);
        setErrorMsg(
          data?.error ||
            'No se pudo generar una evaluación válida desde Gemini. Tus parámetros se conservan para que puedas reintentar.'
        );
        setIsGenerating(false);
        return;
      }

      const validated = validateGeneratedEvaluationOutput(
        data?.evaluation,
        inputCheck.data.cantidadPreguntas
      );

      if (!validated.valid) {
        const details: string[] = [];
        if (validated.missingFields.length > 0) {
          details.push(`Secciones faltantes: ${validated.missingFields.join(', ')}`);
        }
        if (validated.invalidFields.length > 0) {
          details.push(`Elementos incompletos: ${validated.invalidFields.join(', ')}`);
        }
        setErrorDetails(details);
        setErrorMsg(validated.error);
        setIsGenerating(false);
        return;
      }

      const generated = validated.data;
      const baseCreated: Evaluation = {
        id: `eval-${Date.now()}`,
        institutionId: user.institutionId,
        authorUid: user.uid,
        authorName: user.name,
        ownerUid: user.uid,
        titulo: generated.titulo,
        tipo: inputCheck.data.tipoEvaluacion,
        asignatura: inputCheck.data.asignatura,
        curso: inputCheck.data.curso,
        tema: inputCheck.data.tema,
        dificultad: inputCheck.data.dificultad,
        tiempoEstimado: generated.tiempoEstimado,
        nivelesCognitivos: generated.nivelesCognitivos,
        objetivoAprendizaje: inputCheck.data.objetivoAprendizaje,
        instruccionesEstudiantes: generated.instruccionesEstudiantes,
        criteriosCorreccion: generated.criteriosCorreccion,
        preguntas: generated.preguntas,
        rubrica: generated.rubrica,
        estado: 'Pendiente de revisión',
        autor: user.name,
        createdAtLabel: 'Hoy',
        actualizado: 'Ahora mismo',
        historialBasico: [],
      };

      const { reglasConsideradas, requisitosRevision } = evaluateEvaluationCompliance(
        baseCreated,
        snapshot
      );
      const created: Evaluation = {
        ...baseCreated,
        reglasConsideradas,
        requisitosRevision,
      };

      addGeneratedEvaluation(created);
    } catch {
      setErrorMsg(
        'No se pudo conectar con el servicio de generación de evaluaciones. Comprueba tu conexión y vuelve a intentarlo.'
      );
    } finally {
      submitLockRef.current = false;
      setIsGenerating(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runGeneration();
  };

  return (
    <AppShell mobileTitle="Creador de evaluaciones" mobileBackTo="dashboard">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg text-light-on-surface">
              Creador de evaluaciones y rúbricas
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Genera pruebas con instrucciones para estudiantes, clave de respuestas separada, criterios de corrección y rúbrica editable pendiente de revisión humana.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('evaluation-viewer')}
            className="font-label text-label-md text-light-primary hover:underline self-start sm:self-auto"
          >
            Ver última evaluación
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-6">
          {/* 1. Tipo de evaluación */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4">
            <h2 className="font-title text-title-lg text-light-on-surface">1. Tipo de evaluación</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {evalTypes.map((et) => (
                <label
                  key={et.value}
                  className={`cursor-pointer rounded-md border p-4 flex flex-col gap-1 transition-colors ${
                    tipo === et.value
                      ? 'border-light-primary bg-light-primary-container/40'
                      : 'border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-md text-light-on-surface">{et.value}</span>
                    <input
                      type="radio"
                      name="tipo"
                      value={et.value}
                      checked={tipo === et.value}
                      onChange={() => setTipo(et.value)}
                      className="text-light-primary focus:ring-light-primary"
                    />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant">{et.desc}</span>
                </label>
              ))}
            </div>
          </section>

          {/* 2. Contexto, dificultad y objetivo de aprendizaje */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4">
            <h2 className="font-title text-title-lg text-light-on-surface">
              2. Contexto, dificultad y objetivo de aprendizaje
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Asignatura</span>
                <select
                  value={asignatura}
                  onChange={(e) => setAsignatura(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md"
                >
                  {Array.from(
                    new Set([
                      ...activeSubjects.map((s) => s.nombre),
                      'Biología y Geología',
                      'Física y Química',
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
                <span className="font-label text-label-md text-light-on-surface">Curso</span>
                <select
                  value={curso}
                  onChange={(e) => setCurso(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md"
                >
                  {Array.from(
                    new Set([
                      ...activeCourses.map((c) => c.nombre),
                      '2.º ESO',
                      '3.º ESO',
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
                <span className="font-label text-label-md text-light-on-surface">Tema</span>
                <input
                  type="text"
                  required
                  value={tema}
                  onChange={(e) => setTema(e.target.value)}
                  placeholder="Ej. La célula eucariota y sus orgánulos"
                  className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Dificultad</span>
                <select
                  value={dificultad}
                  onChange={(e) => setDificultad(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md"
                >
                  <option>Básica (Comprensión)</option>
                  <option>Media (Aplicación y análisis)</option>
                  <option>Avanzada (Síntesis y evaluación)</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">Cantidad de preguntas (3–12)</span>
                <input
                  type="number"
                  min={3}
                  max={12}
                  value={numPreguntas}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10);
                    setNumPreguntas(Number.isNaN(parsed) ? 3 : parsed);
                  }}
                  onBlur={() =>
                    setNumPreguntas((prev) => Math.max(3, Math.min(12, Math.round(prev || 3))))
                  }
                  className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md tabular-nums"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5 pt-1">
              <span className="font-label text-label-md text-light-on-surface">Objetivo de aprendizaje</span>
              <textarea
                rows={3}
                required
                value={objetivoAprendizaje}
                onChange={(e) => setObjetivoAprendizaje(e.target.value)}
                placeholder="Describe qué debe demostrar el alumnado al completar esta evaluación..."
                className="w-full rounded border border-light-outline-variant px-3.5 py-2.5 font-body text-body-md"
              />
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Evita incluir datos personales o identificativos de estudiantes en el objetivo o tema.
              </span>
            </label>
          </section>

          {/* 3. Tipos de preguntas e instrumentos */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4">
            <h2 className="font-title text-title-lg text-light-on-surface">3. Tipos de preguntas e instrumentos</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {questionFormats.map((fmt) => (
                <label
                  key={fmt}
                  className="flex items-center gap-3 p-3.5 rounded border border-light-outline-variant/80 hover:bg-light-surface-container-low cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={formatos.includes(fmt)}
                    onChange={() => toggleFormat(fmt)}
                    className="rounded text-light-primary focus:ring-light-primary"
                  />
                  <span className="font-body text-body-md text-light-on-surface">{fmt}</span>
                </label>
              ))}
              <label className="flex items-center gap-3 p-3.5 rounded border border-light-outline-variant/80 hover:bg-light-surface-container-low cursor-pointer">
                <input
                  type="checkbox"
                  checked={incluirRubrica}
                  onChange={(e) => setIncluirRubrica(e.target.checked)}
                  className="rounded text-light-primary focus:ring-light-primary"
                />
                <span className="font-body text-body-md text-light-on-surface">
                  Incluir rúbrica institucional ampliada
                </span>
              </label>
            </div>
          </section>

          {/* 4. Reglas institucionales activas para evaluación */}
          <section className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">policy</span>
                <h2 className="font-title text-title-md text-light-on-surface">
                  Criterios institucionales considerados en esta evaluación
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm tabular-nums">
                {snapshot.reglasActivas.length} regla(s) · {snapshot.camposObligatorios.length} campo(s) ·{' '}
                {snapshot.documentosReferencia.length} doc(s).
              </span>
            </div>

            {snapshot.summaryLines.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No hay reglas, formatos ni documentos de referencia activos configurados por Coordinación para evaluaciones.
              </p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-body text-body-sm text-light-on-surface-variant">
                {snapshot.summaryLines.map((line, idx) => (
                  <li key={idx} className="p-2 rounded bg-light-surface-container-low/60 border border-light-outline-variant/40">
                    {line}
                  </li>
                ))}
              </ul>
            )}

            <p className="font-body text-body-sm text-light-on-surface-variant">{INSTITUTIONAL_RULES_DISCLAIMER}</p>
          </section>

          {isGenerating && (
            <div
              role="status"
              className="rounded-md bg-light-primary-container/50 border border-light-primary/30 p-4 flex items-center gap-3"
            >
              <span className="material-symbols-outlined text-[22px] text-light-primary animate-spin shrink-0" aria-hidden="true">
                progress_activity
              </span>
              <div className="flex flex-col">
                <span className="font-title text-title-md text-light-on-surface">
                  Generando prueba, clave docente y rúbrica con Gemini...
                </span>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  Separando la vista del estudiante de la clave de respuestas y criterios de corrección para {curso}.
                </span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex flex-col gap-3 p-4 rounded-md bg-light-error-container border border-light-error/30 text-light-on-error-container"
            >
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-[20px] shrink-0 mt-0.5" aria-hidden="true">
                  error
                </span>
                <div className="flex flex-col gap-1 flex-1">
                  <span className="font-title text-title-sm">{errorMsg}</span>
                  {errorDetails.length > 0 && (
                    <ul className="list-disc pl-5 font-body text-body-sm flex flex-col gap-0.5">
                      {errorDetails.map((detail, idx) => (
                        <li key={idx}>{detail}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => void runGeneration()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-error text-light-on-error font-label text-label-md hover:opacity-90 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
                  <span>Reintentar generación</span>
                </button>
              </div>
            </div>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              El resultado se guardará automáticamente como <strong className="font-medium text-light-on-surface">Pendiente de revisión</strong>.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isGenerating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 disabled:opacity-70"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">assignment_add</span>
                <span>{isGenerating ? 'Generando...' : 'Generar evaluación y rúbrica'}</span>
              </button>
            </div>
          </footer>
        </form>
      </div>
    </AppShell>
  );
};
