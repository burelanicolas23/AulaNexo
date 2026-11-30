import React, { useEffect, useMemo, useRef, useState } from 'react';
import { canEditOwnMaterial, canReviewMaterials } from '../auth/rbac';
import { AppShell } from '../components/AppShell';
import { CoordinatorReviewPanel } from '../components/CoordinatorReviewPanel';
import { InstitutionalRulesComplianceCard } from '../components/InstitutionalRulesComplianceCard';
import { RecordMetadataPanel } from '../components/RecordMetadataPanel';
import { SectionFlagBanner } from '../components/SectionFlagBanner';
import { StatusBadge } from '../components/StatusBadge';
import { useAulaNexo } from '../context/AulaNexoContext';
import { auth } from '../firebase';
import { Evaluation, RubricRow, SectionCorrectionFlag } from '../types';
import { scanObjectStringsForStudentPii } from '../utils/piiValidation';
import {
  buildActiveRulesSnapshot,
  evaluateEvaluationCompliance,
} from '../utils/institutionalRulesCompliance';
import {
  EVALUATION_REVIEW_SECTIONS,
  getSectionFlag,
  isPendingReviewStatus,
  isReturnedForChangesStatus,
  sanitizeSectionFlags,
  toggleSectionFlag,
} from '../utils/reviewWorkflow';

type EvalTab = 'est' | 'doc' | 'rub';

export const EvaluationViewerScreen: React.FC = () => {
  const {
    user,
    effectiveRole,
    activeEvaluation,
    institutionalRules,
    rulesConfig,
    templates,
    referenceDocuments,
    saveEvaluation,
    submitEvaluationForReview,
    archiveEvaluation,
    commentReview,
    navigate,
  } = useAulaNexo();
  const [evalDoc, setEvalDoc] = useState<Evaluation>(activeEvaluation);
  const [draftFlags, setDraftFlags] = useState<SectionCorrectionFlag[]>(() =>
    sanitizeSectionFlags(activeEvaluation.seccionesPorCorregir)
  );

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

  const compliance = useMemo(() => {
    if (evalDoc.reglasConsideradas !== undefined) {
      return {
        reglasConsideradas: evalDoc.reglasConsideradas,
        requisitosRevision: evalDoc.requisitosRevision || [],
      };
    }
    return evaluateEvaluationCompliance(evalDoc, snapshot);
  }, [evalDoc, snapshot]);
  const [activeTab, setActiveTab] = useState<EvalTab>('est');
  const [editingQuestionIdx, setEditingQuestionIdx] = useState<number | null>(null);
  const [editingKeyIdx, setEditingKeyIdx] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refiningAction, setRefiningAction] = useState<string | null>(null);
  const archiveDialogRef = useRef<HTMLDialogElement>(null);
  const refineLockRef = useRef(false);
  const savingLockRef = useRef(false);

  useEffect(() => {
    setEvalDoc(activeEvaluation);
    setDraftFlags(sanitizeSectionFlags(activeEvaluation.seccionesPorCorregir));
    setEditingQuestionIdx(null);
    setEditingKeyIdx(null);
  }, [activeEvaluation]);

  const isEditable = canEditOwnMaterial(
    effectiveRole,
    user.uid,
    user.name,
    evalDoc.ownerUid,
    evalDoc.autor,
    evalDoc.estado
  );
  const isCoordinatorReviewer = canReviewMaterials(effectiveRole);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setToastMsg(msg);
  };

  const validateEvalDraft = (): boolean => {
    if (evalDoc.titulo.trim().length < 4) {
      setErrorMsg('El título de la evaluación debe tener al menos 4 caracteres.');
      return false;
    }
    if (!evalDoc.preguntas || evalDoc.preguntas.length === 0) {
      setErrorMsg('La evaluación debe contener al menos una pregunta.');
      return false;
    }
    const invalidQuestion = evalDoc.preguntas.find(
      (q) => !q.enunciado.trim() || !q.respuestaCorrecta.trim()
    );
    if (invalidQuestion) {
      setErrorMsg('Todas las preguntas deben tener enunciado y respuesta esperada.');
      return false;
    }
    const invalidRubric = evalDoc.rubrica.find(
      (r) => !r.criterio.trim() || !r.excelente.trim() || !r.adecuado.trim() || !r.enProceso.trim()
    );
    if (invalidRubric) {
      setErrorMsg('Completa todas las celdas de la rúbrica antes de guardar o enviar.');
      return false;
    }
    const piiError = scanObjectStringsForStudentPii(evalDoc);
    if (piiError) {
      setErrorMsg(piiError);
      return false;
    }
    setErrorMsg(null);
    return true;
  };

  const handleSaveChanges = () => {
    if (!isEditable || savingLockRef.current) return;
    if (!validateEvalDraft()) return;
    savingLockRef.current = true;
    try {
      saveEvaluation(evalDoc);
      setEditingQuestionIdx(null);
      setEditingKeyIdx(null);
      showToast('Cambios guardados en la evaluación y en su rúbrica vinculada.');
    } finally {
      window.setTimeout(() => {
        savingLockRef.current = false;
      }, 300);
    }
  };

  const handleSendReview = () => {
    if (!isEditable || savingLockRef.current) return;
    if (!validateEvalDraft()) return;
    savingLockRef.current = true;
    try {
      submitEvaluationForReview(evalDoc.id, evalDoc);
      setEvalDoc((prev) => ({ ...prev, estado: 'Pendiente de revisión' }));
      showToast('Evaluación enviada a Coordinación Académica para revisión.');
    } finally {
      window.setTimeout(() => {
        savingLockRef.current = false;
      }, 300);
    }
  };

  const handleQuickToggleSection = (seccion: string) => {
    if (!isCoordinatorReviewer) return;
    const next = toggleSectionFlag(draftFlags, seccion, undefined, user.name, 'Hoy');
    const added = next.some((f) => f.seccion.toLowerCase() === seccion.toLowerCase());
    setDraftFlags(next);
    setEvalDoc((prev) => ({ ...prev, seccionesPorCorregir: next }));
    commentReview(
      evalDoc.id,
      added ? `Sección marcada para corregir: ${seccion}.` : `Marca retirada de: ${seccion}.`,
      next
    );
    showToast(
      added ? `Sección «${seccion}» marcada para corregir.` : `Marca retirada de «${seccion}».`
    );
  };

  const handleExportPdf = () => {
    window.print();
    showToast(
      activeTab === 'est'
        ? 'Hoja del estudiante preparada para exportar o imprimir (sin respuestas).'
        : 'Vista actual preparada para exportar o imprimir.'
    );
  };

  const handleRefine = async (
    action: 'regenerar_pregunta' | 'cambiar_dificultad' | 'adaptar_lenguaje' | 'agregar_rubrica'
  ) => {
    if (!isEditable || refineLockRef.current || refiningAction !== null) return;
    const piiError = scanObjectStringsForStudentPii(evalDoc);
    if (piiError) {
      setErrorMsg(piiError);
      return;
    }

    refineLockRef.current = true;
    setRefiningAction(action);
    setErrorMsg(null);
    setToastMsg(null);

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        setErrorMsg('Tu sesión institucional no está activa. Vuelve a iniciar sesión para ajustar la evaluación.');
        return;
      }

      const response = await fetch('/api/evaluations/refine', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          evaluation: evalDoc,
          action,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        evaluation?: Evaluation;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.evaluation) {
        setErrorMsg(
          data?.error || 'No se pudo completar el ajuste con Gemini. Se conserva tu versión actual.'
        );
        return;
      }

      const updated: Evaluation = {
        ...evalDoc,
        ...data.evaluation,
        estado: evalDoc.estado === 'Aprobado' ? 'Aprobado' : evalDoc.estado,
      };
      setEvalDoc(updated);
      saveEvaluation(updated);
      if (action === 'agregar_rubrica') {
        setActiveTab('rub');
      }
      showToast(data.message || 'Evaluación ajustada con Gemini y guardada.');
    } catch {
      setErrorMsg('No se pudo conectar con el servidor para ajustar la evaluación. Inténtalo de nuevo.');
    } finally {
      refineLockRef.current = false;
      setRefiningAction(null);
    }
  };

  const updateQuestionField = (
    idx: number,
    field: 'enunciado' | 'respuestaCorrecta' | 'criterioAsociado' | 'explicacionDocente',
    value: string
  ) => {
    if (!isEditable) return;
    setEvalDoc((prev) => ({
      ...prev,
      preguntas: prev.preguntas.map((q, i) => (i === idx ? { ...q, [field]: value } : q)),
    }));
  };

  const updateQuestionOption = (qIdx: number, optIdx: number, value: string) => {
    if (!isEditable) return;
    setEvalDoc((prev) => ({
      ...prev,
      preguntas: prev.preguntas.map((q, i) =>
        i === qIdx
          ? {
              ...q,
              opciones: q.opciones.map((o, j) => (j === optIdx ? value : o)),
            }
          : q
      ),
    }));
  };

  const updateRubricCell = (index: number, field: keyof RubricRow, value: string) => {
    if (!isEditable) return;
    setEvalDoc((prev) => {
      const rubrica = prev.rubrica.map((row, idx) => (idx === index ? { ...row, [field]: value } : row));
      return { ...prev, rubrica };
    });
  };

  const addRubricRow = () => {
    if (!isEditable) return;
    setEvalDoc((prev) => ({
      ...prev,
      rubrica: [
        ...prev.rubrica,
        {
          criterio: 'Nuevo criterio',
          excelente: 'Explica con rigor y ejemplifica adecuadamente.',
          adecuado: 'Responde correctamente con menor detalle.',
          enProceso: 'Presenta imprecisiones conceptuales.',
        },
      ],
    }));
  };

  const removeRubricRow = (index: number) => {
    if (!isEditable || evalDoc.rubrica.length <= 1) return;
    setEvalDoc((prev) => ({
      ...prev,
      rubrica: prev.rubrica.filter((_, idx) => idx !== index),
    }));
  };

  const totalPuntos = evalDoc.preguntas.reduce((acc, q) => acc + (Number(q.puntos) || 0), 0);

  return (
    <AppShell
      mobileTitle="Evaluación generada"
      mobileBackTo={effectiveRole === 'docente' ? 'evaluation-creator' : 'library'}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        {/* Cabecera */}
        <header className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  navigate(effectiveRole === 'docente' ? 'evaluation-creator' : 'coordination')
                }
                className="inline-flex items-center gap-1 text-light-primary font-label text-label-md hover:underline no-print"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                <span>{effectiveRole === 'docente' ? 'Volver al creador' : 'Volver a Coordinación'}</span>
              </button>
              <StatusBadge status={evalDoc.estado} />
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-md">
                {evalDoc.tipo} · {evalDoc.preguntas.length} preguntas
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant/60 font-label text-label-md">
                {evalDoc.dificultad}
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">{evalDoc.titulo}</h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {evalDoc.curso} · {evalDoc.asignatura} · Autor: {evalDoc.autor} · Niveles cognitivos: {evalDoc.nivelesCognitivos}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 no-print">
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">picture_as_pdf</span>
              <span>Exportar PDF</span>
            </button>
            {isEditable && (
              <>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
                  <span>Guardar cambios</span>
                </button>
                {!isPendingReviewStatus(evalDoc.estado) && (
                  <button
                    type="button"
                    onClick={handleSendReview}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">send</span>
                    <span>
                      {isReturnedForChangesStatus(evalDoc.estado)
                        ? 'Reenviar a revisión'
                        : 'Enviar a revisión'}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {isPendingReviewStatus(evalDoc.estado) && (
          <div
            role="status"
            className="flex items-start gap-2.5 p-3.5 rounded-md bg-warning-container/60 border border-warning/30 text-on-warning-container no-print"
          >
            <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">
              hourglass_top
            </span>
            <span className="font-body text-body-sm">
              Evaluación pendiente de revisión humana por Coordinación Académica antes de su publicación oficial en la Biblioteca.
            </span>
          </div>
        )}

        {(isReturnedForChangesStatus(evalDoc.estado) || draftFlags.length > 0) && (
          <div
            role="alert"
            className="p-4 rounded-md bg-error-container/75 border border-error/40 text-on-error-container flex flex-col gap-2 no-print"
          >
            <div className="flex items-center gap-2 font-title text-title-sm">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                assignment_return
              </span>
              <span>
                {isReturnedForChangesStatus(evalDoc.estado)
                  ? `Devuelto para cambios · ${draftFlags.length} ${
                      draftFlags.length === 1 ? 'sección marcada' : 'secciones marcadas'
                    }`
                  : `Secciones marcadas por Coordinación (${draftFlags.length})`}
              </span>
            </div>
            {draftFlags.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {draftFlags.map((flag) => (
                  <li
                    key={flag.seccion}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-surface-container-lowest border border-error/30 font-label text-label-sm text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[14px] text-error" aria-hidden="true">
                      flag
                    </span>
                    <span>{flag.seccion}</span>
                    {flag.nota ? (
                      <span className="text-light-on-surface-variant font-body">· {flag.nota}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {evalDoc.reviewComment && (
          <div
            role="status"
            className="p-4 rounded-md bg-info-container/70 border border-info/30 text-on-info-container flex flex-col gap-1 no-print"
          >
            <div className="flex items-center gap-2 font-label text-label-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">rate_review</span>
              <span>
                Observaciones de Coordinación ({evalDoc.reviewedBy || 'Coordinación Académica'}):
              </span>
            </div>
            <p className="font-body text-body-md">{evalDoc.reviewComment}</p>
          </div>
        )}

        {!isEditable && !isCoordinatorReviewer && (
          <div
            role="status"
            className="flex items-center gap-2.5 p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant no-print"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">lock</span>
            <span className="font-body text-body-sm">
              Vista de solo lectura: únicamente el docente autor puede modificar sus evaluaciones antes de su aprobación.
            </span>
          </div>
        )}

        {toastMsg && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 p-3.5 rounded-md bg-success-container border border-success/30 text-on-success-container no-print"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">check_circle</span>
              <span className="font-body text-body-md">{toastMsg}</span>
            </div>
            <button type="button" onClick={() => setToastMsg(null)} aria-label="Cerrar aviso">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 p-3.5 rounded-md bg-light-error-container border border-light-error/30 text-light-on-error-container no-print"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">error</span>
              <span className="font-body text-body-md">{errorMsg}</span>
            </div>
            <button type="button" onClick={() => setErrorMsg(null)} aria-label="Cerrar aviso">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        )}

        {/* Pestañas: separación clara entre hoja del estudiante, clave/criterios docentes y rúbrica editable */}
        <div
          role="tablist"
          aria-label="Vistas de evaluación"
          className="flex flex-wrap items-center gap-1 border-b border-light-outline-variant no-print"
        >
          <button
            id="tab-est"
            type="button"
            role="tab"
            aria-selected={activeTab === 'est'}
            aria-controls="panel-est"
            onClick={() => setActiveTab('est')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg transition-colors ${
              activeTab === 'est'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Vista del estudiante
          </button>
          <button
            id="tab-doc"
            type="button"
            role="tab"
            aria-selected={activeTab === 'doc'}
            aria-controls="panel-doc"
            onClick={() => setActiveTab('doc')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg transition-colors ${
              activeTab === 'doc'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Clave y criterios del docente
          </button>
          <button
            id="tab-rub"
            type="button"
            role="tab"
            aria-selected={activeTab === 'rub'}
            aria-controls="panel-rub"
            onClick={() => setActiveTab('rub')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg transition-colors ${
              activeTab === 'rub'
                ? 'border-light-primary text-light-primary'
                : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            Rúbrica editable
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <div className="xl:col-span-2">
            {/* Panel 1: Vista visible para estudiantes (sin respuestas ni clave docente) */}
            {activeTab === 'est' && (
              <section
                id="panel-est"
                role="tabpanel"
                aria-labelledby="tab-est"
                className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-6"
              >
                <div className="border-b border-light-outline-variant/40 pb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-title text-title-lg text-light-on-surface">
                      Prueba {evalDoc.tipo.toLowerCase()}: {evalDoc.titulo}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Nombre y apellidos: _____________________________ · Fecha: ___/___/2026
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    <span>Tiempo: {evalDoc.tiempoEstimado}</span>
                    <span>·</span>
                    <span>Total: {totalPuntos} pts</span>
                  </div>
                </div>

                {/* Instrucciones visibles para estudiantes */}
                {(() => {
                  const flag = getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[0]);
                  return (
                    <div
                      className={`rounded-md p-4 flex flex-col gap-2 border ${
                        flag
                          ? 'bg-error-container/15 border-error/60'
                          : 'bg-light-surface-container-low border-light-outline-variant/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-title text-title-sm text-light-on-surface">
                          Instrucciones para estudiantes
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-label text-label-sm text-light-on-surface-variant">
                            Visible para el alumnado
                          </span>
                          <SectionFlagBanner
                            flag={flag}
                            isReviewer={isCoordinatorReviewer}
                            onQuickToggle={() => handleQuickToggleSection(EVALUATION_REVIEW_SECTIONS[0])}
                          />
                        </div>
                      </div>
                      {isEditable ? (
                        <textarea
                          rows={3}
                          aria-label="Instrucciones para estudiantes"
                          value={evalDoc.instruccionesEstudiantes || ''}
                          placeholder="Lee cada pregunta con atención antes de responder..."
                          onChange={(e) =>
                            setEvalDoc((prev) => ({ ...prev, instruccionesEstudiantes: e.target.value }))
                          }
                          className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface"
                        />
                      ) : (
                        <p className="font-body text-body-md text-light-on-surface">
                          {evalDoc.instruccionesEstudiantes ||
                            'Lee atentamente cada enunciado antes de contestar, revisa tus respuestas y administra el tiempo disponible.'}
                        </p>
                      )}
                    </div>
                  );
                })()}

                <div
                  className={`flex flex-col gap-3 ${
                    getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[1])
                      ? 'rounded-md border border-error/60 bg-error-container/15 p-3'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-title text-title-sm text-light-on-surface">
                      {EVALUATION_REVIEW_SECTIONS[1]}
                    </span>
                    <SectionFlagBanner
                      flag={getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[1])}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(EVALUATION_REVIEW_SECTIONS[1])}
                    />
                  </div>
                {evalDoc.preguntas.map((q, idx) => (
                  <article
                    key={idx}
                    className="flex flex-col gap-2.5 p-4 rounded-md bg-light-surface-container-low/50 border border-light-outline-variant/50"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-md text-light-primary">
                        Pregunta {idx + 1} · {q.tipo}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-mono text-mono-sm tabular-nums">
                          {q.puntos} pts
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                            q.nivelCognitivo.toLowerCase().includes('análisis') ||
                            q.nivelCognitivo.toLowerCase().includes('evaluación')
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-info-container text-on-info-container'
                          }`}
                        >
                          {q.nivelCognitivo}
                        </span>
                        {isEditable && (
                          <button
                            type="button"
                            onClick={() => setEditingQuestionIdx(editingQuestionIdx === idx ? null : idx)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-primary-container/40 no-print"
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              {editingQuestionIdx === idx ? 'check' : 'edit'}
                            </span>
                            <span>{editingQuestionIdx === idx ? 'Listo' : 'Editar'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {isEditable && editingQuestionIdx === idx ? (
                      <div className="flex flex-col gap-2">
                        <textarea
                          rows={3}
                          value={q.enunciado}
                          onChange={(e) => updateQuestionField(idx, 'enunciado', e.target.value)}
                          aria-label={`Editar enunciado de la pregunta ${idx + 1}`}
                          className="w-full rounded border border-light-primary bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/20"
                        />
                        {q.opciones && q.opciones.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Opciones de respuesta
                            </span>
                            {q.opciones.map((opt, optIdx) => (
                              <input
                                key={optIdx}
                                type="text"
                                value={opt}
                                onChange={(e) => updateQuestionOption(idx, optIdx, e.target.value)}
                                aria-label={`Editar opción ${optIdx + 1} de la pregunta ${idx + 1}`}
                                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-body text-body-sm text-light-on-surface"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        <p className="font-body text-body-md text-light-on-surface font-medium">{q.enunciado}</p>
                        {q.opciones && q.opciones.length > 0 && (
                          <ul className="flex flex-col gap-1.5 pl-1 font-body text-body-md text-light-on-surface-variant">
                            {q.opciones.map((opt, optIdx) => (
                              <li key={optIdx}>{opt}</li>
                            ))}
                          </ul>
                        )}
                        {q.tipo.toLowerCase().includes('verdadero') && (
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            [ ] Verdadero &nbsp;&nbsp;&nbsp; [ ] Falso
                          </p>
                        )}
                      </>
                    )}
                  </article>
                ))}
                </div>
              </section>
            )}

            {/* Panel 2: Clave de respuestas y criterios de corrección exclusivos del docente */}
            {activeTab === 'doc' && (
              <section
                id="panel-doc"
                role="tabpanel"
                aria-labelledby="tab-doc"
                className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-5"
              >
                <div
                  role="alert"
                  className="flex items-center gap-2.5 p-3 rounded-md bg-light-primary-container/60 text-light-on-primary-container"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">lock</span>
                  <span className="font-label text-label-md">
                    Contenido exclusivo para el docente y Coordinación Académica. No se muestra en la vista del estudiante.
                  </span>
                </div>

                {evalDoc.objetivoAprendizaje && (
                  <div className="rounded-md bg-light-surface-container-low/70 border border-light-outline-variant/50 p-4 flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-primary">Objetivo de aprendizaje evaluado</span>
                    <p className="font-body text-body-md text-light-on-surface">{evalDoc.objetivoAprendizaje}</p>
                  </div>
                )}

                {(() => {
                  const flag = getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[3]);
                  return (
                    <div
                      className={`rounded-md p-4 flex flex-col gap-2 border ${
                        flag
                          ? 'bg-error-container/15 border-error/60'
                          : 'bg-light-surface-container-low/70 border-light-outline-variant/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-title text-title-sm text-light-on-surface">
                          Criterios generales de corrección
                        </span>
                        <SectionFlagBanner
                          flag={flag}
                          isReviewer={isCoordinatorReviewer}
                          onQuickToggle={() => handleQuickToggleSection(EVALUATION_REVIEW_SECTIONS[3])}
                        />
                      </div>
                      {isEditable ? (
                        <textarea
                          rows={3}
                          aria-label="Criterios generales de corrección"
                          value={evalDoc.criteriosCorreccion || ''}
                          onChange={(e) =>
                            setEvalDoc((prev) => ({ ...prev, criteriosCorreccion: e.target.value }))
                          }
                          placeholder="Indica pautas generales de calificación, ponderación y corrección..."
                          className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-body text-body-md text-light-on-surface"
                        />
                      ) : (
                        <p className="font-body text-body-md text-light-on-surface">
                          {evalDoc.criteriosCorreccion ||
                            'Aplicar la puntuación asignada a cada pregunta valorando el rigor conceptual y el uso de vocabulario disciplinar.'}
                        </p>
                      )}
                    </div>
                  );
                })()}

                <div
                  className={`flex flex-col gap-2 ${
                    getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[2])
                      ? 'rounded-md border border-error/60 bg-error-container/15 p-3'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-title text-title-sm text-light-on-surface">
                      {EVALUATION_REVIEW_SECTIONS[2]}
                    </span>
                    <SectionFlagBanner
                      flag={getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[2])}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(EVALUATION_REVIEW_SECTIONS[2])}
                    />
                  </div>
                <div className="divide-y divide-light-outline-variant/40">
                  {evalDoc.preguntas.map((q, idx) => (
                    <div key={idx} className="py-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-label text-label-md text-light-primary">
                          Pregunta {idx + 1} · {q.tipo} ({q.puntos} pts)
                        </span>
                        {isEditable && (
                          <button
                            type="button"
                            onClick={() => setEditingKeyIdx(editingKeyIdx === idx ? null : idx)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-label text-label-sm hover:bg-light-primary-container/40 no-print"
                          >
                            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                              {editingKeyIdx === idx ? 'check' : 'edit'}
                            </span>
                            <span>{editingKeyIdx === idx ? 'Listo' : 'Editar clave'}</span>
                          </button>
                        )}
                      </div>

                      {isEditable && editingKeyIdx === idx ? (
                        <div className="flex flex-col gap-2 pt-1">
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Respuesta esperada
                            </span>
                            <textarea
                              rows={2}
                              value={q.respuestaCorrecta}
                              onChange={(e) => updateQuestionField(idx, 'respuestaCorrecta', e.target.value)}
                              className="w-full rounded border border-light-primary bg-light-surface-container-lowest px-3 py-1.5 font-body text-body-sm"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Criterio asociado
                            </span>
                            <input
                              type="text"
                              value={q.criterioAsociado}
                              onChange={(e) => updateQuestionField(idx, 'criterioAsociado', e.target.value)}
                              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-body text-body-sm"
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              Criterio de corrección / explicación docente
                            </span>
                            <textarea
                              rows={2}
                              value={q.explicacionDocente}
                              onChange={(e) => updateQuestionField(idx, 'explicacionDocente', e.target.value)}
                              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-body text-body-sm"
                            />
                          </label>
                        </div>
                      ) : (
                        <>
                          <p className="font-title text-title-md text-light-on-surface">
                            Respuesta esperada: {q.respuestaCorrecta}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            <strong className="font-medium text-light-on-surface">Criterio de corrección ({q.criterioAsociado}):</strong>{' '}
                            {q.explicacionDocente}
                          </p>
                        </>
                      )}
                    </div>
                  ))}
                </div>
                </div>
              </section>
            )}

            {/* Panel 3: Editor de rúbrica editable */}
            {activeTab === 'rub' && (
              <section
                id="panel-rub"
                role="tabpanel"
                aria-labelledby="tab-rub"
                className={`bg-light-surface-container-lowest rounded-md border shadow-sm p-6 flex flex-col gap-4 ${
                  getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[4])
                    ? 'border-error/60'
                    : 'border-light-outline-variant/60'
                }`}
              >
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <h2 className="font-title text-title-lg text-light-on-surface">
                      Rúbrica de evaluación ({evalDoc.titulo})
                    </h2>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">
                      Registro de rúbrica: {evalDoc.rubricId || `rub-${evalDoc.id}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <SectionFlagBanner
                      flag={getSectionFlag(draftFlags, EVALUATION_REVIEW_SECTIONS[4])}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(EVALUATION_REVIEW_SECTIONS[4])}
                    />
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">Escala 1–4</span>
                    {isEditable && (
                      <>
                        <button
                          type="button"
                          onClick={addRubricRow}
                          className="font-label text-label-md text-light-primary hover:underline no-print"
                        >
                          + Añadir criterio
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveChanges}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-tertiary no-print"
                        >
                          Guardar rúbrica
                        </button>
                      </>
                    )}
                  </div>
                </header>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse border border-light-outline-variant/60">
                    <thead className="bg-light-surface-container-low">
                      <tr>
                        <th className="p-3 border border-light-outline-variant/60 font-label text-label-md">Criterio</th>
                        <th className="p-3 border border-light-outline-variant/60 font-label text-label-md">Excelente (4)</th>
                        <th className="p-3 border border-light-outline-variant/60 font-label text-label-md">Adecuado (3)</th>
                        <th className="p-3 border border-light-outline-variant/60 font-label text-label-md">En proceso (2)</th>
                        {isEditable && (
                          <th className="p-3 border border-light-outline-variant/60 font-label text-label-md w-12 no-print">
                            Acción
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="font-body text-body-sm">
                      {evalDoc.rubrica.map((row, rIdx) => (
                        <tr key={rIdx}>
                          <td className="p-2 border border-light-outline-variant/60 font-medium align-top">
                            <input
                              type="text"
                              readOnly={!isEditable}
                              aria-label={`Criterio de la fila ${rIdx + 1}`}
                              value={row.criterio}
                              onChange={(e) => updateRubricCell(rIdx, 'criterio', e.target.value)}
                              className="w-full rounded border border-transparent hover:border-light-outline-variant focus:border-light-primary px-2 py-1 font-medium text-body-sm bg-transparent"
                            />
                          </td>
                          <td className="p-2 border border-light-outline-variant/60 align-top">
                            <textarea
                              rows={3}
                              readOnly={!isEditable}
                              aria-label={`Nivel excelente de la fila ${rIdx + 1}`}
                              value={row.excelente}
                              onChange={(e) => updateRubricCell(rIdx, 'excelente', e.target.value)}
                              className="w-full rounded border border-transparent hover:border-light-outline-variant focus:border-light-primary px-2 py-1 text-body-sm bg-transparent"
                            />
                          </td>
                          <td className="p-2 border border-light-outline-variant/60 align-top">
                            <textarea
                              rows={3}
                              readOnly={!isEditable}
                              aria-label={`Nivel adecuado de la fila ${rIdx + 1}`}
                              value={row.adecuado}
                              onChange={(e) => updateRubricCell(rIdx, 'adecuado', e.target.value)}
                              className="w-full rounded border border-transparent hover:border-light-outline-variant focus:border-light-primary px-2 py-1 text-body-sm bg-transparent"
                            />
                          </td>
                          <td className="p-2 border border-light-outline-variant/60 align-top">
                            <textarea
                              rows={3}
                              readOnly={!isEditable}
                              aria-label={`Nivel en proceso de la fila ${rIdx + 1}`}
                              value={row.enProceso}
                              onChange={(e) => updateRubricCell(rIdx, 'enProceso', e.target.value)}
                              className="w-full rounded border border-transparent hover:border-light-outline-variant focus:border-light-primary px-2 py-1 text-body-sm bg-transparent"
                            />
                          </td>
                          {isEditable && (
                            <td className="p-2 border border-light-outline-variant/60 align-top text-center no-print">
                              <button
                                type="button"
                                disabled={evalDoc.rubrica.length <= 1}
                                onClick={() => removeRubricRow(rIdx)}
                                aria-label={`Eliminar criterio ${row.criterio}`}
                                className="p-1.5 rounded text-light-on-surface-variant hover:text-light-error hover:bg-light-error-container/50 disabled:opacity-30"
                              >
                                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                                  delete
                                </span>
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>

          {/* Panel derecho: Revisión de Coordinación o Ajustes docentes con Gemini */}
          {isCoordinatorReviewer ? (
            <CoordinatorReviewPanel
              resourceId={evalDoc.id}
              entityType="evaluacion"
              resourceTitle={evalDoc.titulo}
              estado={evalDoc.estado}
              sectionOptions={EVALUATION_REVIEW_SECTIONS}
              initialFlags={draftFlags}
              reviewComment={evalDoc.reviewComment}
              reviewedBy={evalDoc.reviewedBy}
              onSyncDraftFlags={(flags) => {
                setDraftFlags(flags);
                setEvalDoc((prev) => ({ ...prev, seccionesPorCorregir: flags }));
              }}
            />
          ) : (
            <aside className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-3 no-print">
              <h2 className="font-title text-title-md text-light-on-surface pb-2 border-b border-light-outline-variant/40">
                Ajustes de la evaluación
              </h2>
              <button
                type="button"
                disabled={!isEditable || refiningAction !== null}
                onClick={() => void handleRefine('regenerar_pregunta')}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-light-outline-variant/70 hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-lg text-light-on-surface disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  {refiningAction === 'regenerar_pregunta' ? 'progress_activity' : 'refresh'}
                </span>
                <span>{refiningAction === 'regenerar_pregunta' ? 'Regenerando...' : 'Regenerar pregunta'}</span>
              </button>
              <button
                type="button"
                disabled={!isEditable || refiningAction !== null}
                onClick={() => void handleRefine('cambiar_dificultad')}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-light-outline-variant/70 hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-lg text-light-on-surface disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  {refiningAction === 'cambiar_dificultad' ? 'progress_activity' : 'signal_cellular_alt'}
                </span>
                <span>{refiningAction === 'cambiar_dificultad' ? 'Ajustando...' : 'Cambiar dificultad'}</span>
              </button>
              <button
                type="button"
                disabled={!isEditable || refiningAction !== null}
                onClick={() => void handleRefine('adaptar_lenguaje')}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-light-outline-variant/70 hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-lg text-light-on-surface disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  {refiningAction === 'adaptar_lenguaje' ? 'progress_activity' : 'translate'}
                </span>
                <span>{refiningAction === 'adaptar_lenguaje' ? 'Adaptando...' : 'Adaptar lenguaje'}</span>
              </button>
              <button
                type="button"
                disabled={!isEditable || refiningAction !== null}
                onClick={() => void handleRefine('agregar_rubrica')}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-light-outline-variant/70 hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-lg text-light-on-surface disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  {refiningAction === 'agregar_rubrica' ? 'progress_activity' : 'table_chart'}
                </span>
                <span>{refiningAction === 'agregar_rubrica' ? 'Ampliando rúbrica...' : 'Ampliar rúbrica'}</span>
              </button>
              {isEditable && (
                <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => archiveDialogRef.current?.showModal()}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded text-light-error hover:bg-light-error-container/50 font-label text-label-md"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">archive</span>
                    <span>Archivar evaluación</span>
                  </button>
                </div>
              )}
            </aside>
          )}
        </div>

        <InstitutionalRulesComplianceCard
          reglasConsideradas={compliance.reglasConsideradas}
          requisitosRevision={compliance.requisitosRevision}
        />

        <RecordMetadataPanel
          id={evalDoc.id}
          institutionId={evalDoc.institutionId}
          autor={evalDoc.autor}
          createdAtLabel={evalDoc.createdAtLabel}
          updatedAtLabel={evalDoc.actualizado}
          estado={evalDoc.estado}
          historialBasico={evalDoc.historialBasico}
          entityType="evaluacion"
          rubricId={evalDoc.rubricId || `rub-${evalDoc.id}`}
          defaultOpen={isReturnedForChangesStatus(evalDoc.estado)}
        />
      </div>

      {/* Diálogo de confirmación antes de archivar */}
      <dialog
        ref={archiveDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="eval-archive-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <header className="flex items-start gap-3 mb-4">
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">archive</span>
          </span>
          <div>
            <h2 id="eval-archive-dialog-title" className="font-title text-title-lg text-light-on-surface">
              ¿Archivar esta evaluación?
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Se moverá al archivo de la biblioteca institucional junto con su rúbrica vinculada.
            </p>
          </div>
        </header>
        <footer className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => archiveDialogRef.current?.close()}
            className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => {
              archiveDialogRef.current?.close();
              archiveEvaluation(evalDoc.id);
            }}
            className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-lg hover:opacity-90"
          >
            Sí, archivar
          </button>
        </footer>
      </dialog>
    </AppShell>
  );
};
