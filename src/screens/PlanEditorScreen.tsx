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
import { LessonPlan, SectionCorrectionFlag } from '../types';
import { scanObjectStringsForStudentPii } from '../utils/piiValidation';
import {
  buildActiveRulesSnapshot,
  evaluateLessonPlanCompliance,
} from '../utils/institutionalRulesCompliance';
import {
  getSectionFlag,
  isPendingReviewStatus,
  isReturnedForChangesStatus,
  PLAN_REVIEW_SECTIONS,
  sanitizeSectionFlags,
  toggleSectionFlag,
} from '../utils/reviewWorkflow';

export const PlanEditorScreen: React.FC = () => {
  const {
    user,
    effectiveRole,
    activePlan,
    institutionalRules,
    rulesConfig,
    templates,
    referenceDocuments,
    savePlan,
    submitPlanForReview,
    archivePlan,
    commentReview,
    navigate,
  } = useAulaNexo();
  const [draft, setDraft] = useState<LessonPlan>(activePlan);
  const [draftFlags, setDraftFlags] = useState<SectionCorrectionFlag[]>(() =>
    sanitizeSectionFlags(activePlan.seccionesPorCorregir)
  );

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

  const compliance = useMemo(() => {
    if (draft.reglasConsideradas !== undefined) {
      return {
        reglasConsideradas: draft.reglasConsideradas,
        requisitosRevision: draft.requisitosRevision || [],
      };
    }
    return evaluateLessonPlanCompliance(draft, snapshot);
  }, [draft, snapshot]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refiningAction, setRefiningAction] = useState<string | null>(null);
  const archiveDialogRef = useRef<HTMLDialogElement>(null);
  const refineLockRef = useRef(false);
  const savingLockRef = useRef(false);

  useEffect(() => {
    setDraft(activePlan);
    setDraftFlags(sanitizeSectionFlags(activePlan.seccionesPorCorregir));
  }, [activePlan]);

  const isEditable = canEditOwnMaterial(
    effectiveRole,
    user.uid,
    user.name,
    draft.ownerUid,
    draft.autor,
    draft.estado
  );
  const isCoordinatorReviewer = canReviewMaterials(effectiveRole);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setToastMsg(msg);
  };

  const validatePlanDraft = (): boolean => {
    if (draft.titulo.trim().length < 4) {
      setErrorMsg('El título de la sesión debe tener al menos 4 caracteres.');
      return false;
    }
    if (
      !draft.objetivos.trim() ||
      !draft.actividadesPrincipales.trim() ||
      !(draft.evaluacion || '').trim()
    ) {
      setErrorMsg('Completa los objetivos, las actividades principales y la evaluación antes de guardar o enviar.');
      return false;
    }
    const piiError = scanObjectStringsForStudentPii(draft);
    if (piiError) {
      setErrorMsg(piiError);
      return false;
    }
    setErrorMsg(null);
    return true;
  };

  const handleSave = () => {
    if (!isEditable || savingLockRef.current) return;
    if (!validatePlanDraft()) return;
    savingLockRef.current = true;
    try {
      savePlan(draft);
      showToast('Cambios guardados en tu planificación.');
    } finally {
      window.setTimeout(() => {
        savingLockRef.current = false;
      }, 300);
    }
  };

  const handleExportPdf = () => {
    if (isEditable && validatePlanDraft()) savePlan(draft);
    window.print();
    showToast('Documento preparado para exportación en formato PDF institucional.');
  };

  const handleShare = async () => {
    const shareText = `AulaNexo · ${draft.titulo} (${draft.curso} · ${draft.asignatura})`;
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      // Clipboard may be restricted in sandboxed iframe
    }
    showToast('Enlace de solo lectura copiado para el departamento.');
  };

  const handleSendReview = () => {
    if (!isEditable || savingLockRef.current) return;
    if (!validatePlanDraft()) return;
    savingLockRef.current = true;
    try {
      submitPlanForReview(draft.id, draft);
      setDraft((prev) => ({ ...prev, estado: 'Pendiente de revisión' }));
      showToast('Planificación enviada a Coordinación Académica para revisión.');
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
    setDraft((prev) => ({ ...prev, seccionesPorCorregir: next }));
    commentReview(
      draft.id,
      added ? `Sección marcada para corregir: ${seccion}.` : `Marca retirada de: ${seccion}.`,
      next
    );
    showToast(
      added ? `Sección «${seccion}» marcada para corregir.` : `Marca retirada de «${seccion}».`
    );
  };

  const handleRefine = async (
    action: 'mejorar' | 'simplificar' | 'adaptar_niveles' | 'agregar_actividad' | 'revisar_cumplimiento'
  ) => {
    if (!isEditable || refineLockRef.current || refiningAction !== null) return;
    const piiError = scanObjectStringsForStudentPii(draft);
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
        setErrorMsg('Tu sesión institucional no está activa. Vuelve a iniciar sesión para ajustar la planificación.');
        return;
      }

      const response = await fetch('/api/plans/refine', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ plan: draft, action }),
      });

      const data = (await response.json().catch(() => null)) as {
        plan?: LessonPlan;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.plan) {
        setErrorMsg(
          data?.error || 'No se pudo completar el ajuste con Gemini. Se conserva tu borrador actual.'
        );
        return;
      }

      const updated: LessonPlan = {
        ...draft,
        ...data.plan,
        estado: draft.estado === 'Aprobado' ? 'Aprobado' : draft.estado,
      };
      setDraft(updated);
      savePlan(updated);
      showToast(data.message || 'Planificación ajustada con Gemini y guardada.');
    } catch {
      setErrorMsg('No se pudo conectar con el servidor para ajustar la planificación. Inténtalo de nuevo.');
    } finally {
      refineLockRef.current = false;
      setRefiningAction(null);
    }
  };

  const updateField = (key: keyof LessonPlan, value: string) => {
    if (!isEditable) return;
    setDraft((prev) => {
      if (key === 'criteriosLogro' || key === 'criteriosEvaluacion') {
        return { ...prev, criteriosEvaluacion: value, criteriosLogro: value };
      }
      return { ...prev, [key]: value };
    });
  };

  return (
    <AppShell
      mobileTitle="Planificación generada"
      mobileBackTo={effectiveRole === 'docente' ? 'planner-wizard' : 'library'}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
        {/* Cabecera contextual con acciones principales */}
        <header className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  navigate(effectiveRole === 'docente' ? 'planner-wizard' : 'coordination')
                }
                className="inline-flex items-center gap-1 text-light-primary font-label text-label-md hover:underline no-print"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                <span>
                  {effectiveRole === 'docente' ? 'Volver al asistente' : 'Volver a Coordinación'}
                </span>
              </button>
              <StatusBadge status={draft.estado} />
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-md">
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">verified</span>
                <span>Cumplimiento institucional {draft.cumplimiento} %</span>
              </span>
            </div>
            <h1 className="font-headline text-headline-lg text-light-on-surface">{draft.titulo}</h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {draft.curso} · {draft.asignatura} · Autor: {draft.autor} · Plantilla{' '}
              <span className="font-mono text-mono-sm">{draft.plantilla}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 no-print">
            {isEditable && (
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
                <span>Guardar borrador</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">picture_as_pdf</span>
              <span>Exportar PDF</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">share</span>
              <span>Compartir</span>
            </button>
            {isEditable && !isPendingReviewStatus(draft.estado) && (
              <button
                type="button"
                onClick={handleSendReview}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm hover:bg-light-tertiary"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">send</span>
                <span>
                  {isReturnedForChangesStatus(draft.estado) ? 'Reenviar a revisión' : 'Enviar a revisión'}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* Aviso destacado de material devuelto o con secciones marcadas para corregir */}
        {(isReturnedForChangesStatus(draft.estado) || draftFlags.length > 0) && (
          <div
            role="alert"
            className="p-4 rounded-md bg-error-container/75 border border-error/40 text-on-error-container flex flex-col gap-2 no-print"
          >
            <div className="flex items-center gap-2 font-title text-title-sm">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                assignment_return
              </span>
              <span>
                {isReturnedForChangesStatus(draft.estado)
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

        {/* Observaciones de Coordinación (visibles para docente y coordinador) */}
        {(draft.reviewComment || (draft.comentariosRevision && draft.comentariosRevision.length > 0)) && (
          <div
            role="status"
            className="p-4 rounded-md bg-info-container/70 border border-info/30 text-on-info-container flex flex-col gap-1.5 no-print"
          >
            <div className="flex items-center gap-2 font-label text-label-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">rate_review</span>
              <span>
                Observaciones de Coordinación ({draft.reviewedBy || 'Coordinación Académica'}):
              </span>
            </div>
            <p className="font-body text-body-md">{draft.reviewComment}</p>
          </div>
        )}

        {/* Aviso de solo lectura cuando no tiene permiso de edición */}
        {!isEditable && !isCoordinatorReviewer && (
          <div
            role="status"
            className="flex items-center gap-2.5 p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant no-print"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">lock</span>
            <span className="font-body text-body-sm">
              Vista de solo lectura: únicamente el docente autor puede editar sus borradores propios antes de su aprobación.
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
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              aria-label="Cerrar aviso"
              className="p-1 rounded hover:bg-success/10"
            >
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
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              aria-label="Cerrar aviso"
              className="p-1 rounded hover:bg-light-error/10"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Documento de planificación (2 cols) */}
          <section
            aria-label="Planificación"
            className="xl:col-span-2 bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-5"
          >
            {(() => {
              const titleFlag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[0]);
              return (
                <div
                  className={`flex flex-col gap-2.5 ${
                    titleFlag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      {PLAN_REVIEW_SECTIONS[0]}
                    </span>
                    <SectionFlagBanner
                      flag={titleFlag}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[0])}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="sm:col-span-2 flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-light-on-surface">Título de la sesión</span>
                      <input
                        type="text"
                        readOnly={!isEditable}
                        value={draft.titulo}
                        onChange={(e) => updateField('titulo', e.target.value)}
                        className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className="font-label text-label-md text-light-on-surface">Tiempo estimado</span>
                      <input
                        type="text"
                        readOnly={!isEditable}
                        value={draft.tiempoEstimado}
                        onChange={(e) => updateField('tiempoEstimado', e.target.value)}
                        className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md tabular-nums read-only:bg-light-surface-container-low/60"
                      />
                    </label>
                  </div>
                </div>
              );
            })()}

            {(() => {
              const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[1]);
              return (
                <div
                  className={`flex flex-col gap-2 ${
                    flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-md text-light-on-surface">
                      Objetivos de aprendizaje
                    </span>
                    <SectionFlagBanner
                      flag={flag}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[1])}
                    />
                  </div>
                  <textarea
                    rows={3}
                    aria-label="Objetivos de aprendizaje"
                    readOnly={!isEditable}
                    value={draft.objetivos}
                    onChange={(e) => updateField('objetivos', e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                  />
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(() => {
                const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[2]);
                return (
                  <div
                    className={`flex flex-col gap-2 ${
                      flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-md text-light-on-surface">Competencias clave</span>
                      <SectionFlagBanner
                        flag={flag}
                        isReviewer={isCoordinatorReviewer}
                        onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[2])}
                      />
                    </div>
                    <textarea
                      rows={3}
                      aria-label="Competencias clave"
                      readOnly={!isEditable}
                      value={draft.competencias}
                      onChange={(e) => updateField('competencias', e.target.value)}
                      className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                    />
                  </div>
                );
              })()}
              {(() => {
                const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[3]);
                return (
                  <div
                    className={`flex flex-col gap-2 ${
                      flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-md text-light-on-surface">Materiales requeridos</span>
                      <SectionFlagBanner
                        flag={flag}
                        isReviewer={isCoordinatorReviewer}
                        onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[3])}
                      />
                    </div>
                    <textarea
                      rows={3}
                      aria-label="Materiales requeridos"
                      readOnly={!isEditable}
                      value={draft.materiales}
                      onChange={(e) => updateField('materiales', e.target.value)}
                      className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                    />
                  </div>
                );
              })()}
            </div>

            {(() => {
              const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[4]);
              return (
                <div
                  className={`flex flex-col gap-2 ${
                    flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-md text-light-on-surface">
                      Introducción y activación (10 min)
                    </span>
                    <SectionFlagBanner
                      flag={flag}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[4])}
                    />
                  </div>
                  <textarea
                    rows={2}
                    aria-label="Introducción y activación"
                    readOnly={!isEditable}
                    value={draft.introduccion}
                    onChange={(e) => updateField('introduccion', e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                  />
                </div>
              );
            })()}

            {(() => {
              const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[5]);
              return (
                <div
                  className={`flex flex-col gap-2 ${
                    flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-md text-light-on-surface">
                      Actividades principales (25 min)
                    </span>
                    <SectionFlagBanner
                      flag={flag}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[5])}
                    />
                  </div>
                  <textarea
                    rows={4}
                    aria-label="Actividades principales"
                    readOnly={!isEditable}
                    value={draft.actividadesPrincipales}
                    onChange={(e) => updateField('actividadesPrincipales', e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                  />
                </div>
              );
            })()}

            {(() => {
              const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[6]);
              return (
                <div
                  className={`flex flex-col gap-2 ${
                    flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-md text-light-on-surface">
                      Actividades diferenciadas (Atención a la diversidad / DUA)
                    </span>
                    <SectionFlagBanner
                      flag={flag}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[6])}
                    />
                  </div>
                  <textarea
                    rows={3}
                    aria-label="Actividades diferenciadas"
                    readOnly={!isEditable}
                    value={draft.actividadesDiferenciadas}
                    onChange={(e) => updateField('actividadesDiferenciadas', e.target.value)}
                    className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                  />
                </div>
              );
            })()}

            {(() => {
              const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[7]);
              return (
                <div
                  className={`flex flex-col gap-2 ${
                    flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-md text-light-on-surface">
                      Evaluación de la sesión
                    </span>
                    <SectionFlagBanner
                      flag={flag}
                      isReviewer={isCoordinatorReviewer}
                      onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[7])}
                    />
                  </div>
                  <textarea
                    rows={3}
                    aria-label="Evaluación de la sesión"
                    readOnly={!isEditable}
                    value={draft.evaluacion ?? ''}
                    onChange={(e) => updateField('evaluacion', e.target.value)}
                    placeholder="Instrumentos y dinámica de evaluación formativa o sumativa..."
                    className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                  />
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(() => {
                const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[8]);
                return (
                  <div
                    className={`flex flex-col gap-2 ${
                      flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-md text-light-on-surface">Criterios de logro</span>
                      <SectionFlagBanner
                        flag={flag}
                        isReviewer={isCoordinatorReviewer}
                        onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[8])}
                      />
                    </div>
                    <textarea
                      rows={3}
                      aria-label="Criterios de logro"
                      readOnly={!isEditable}
                      value={draft.criteriosLogro ?? draft.criteriosEvaluacion}
                      onChange={(e) => updateField('criteriosLogro', e.target.value)}
                      className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                    />
                  </div>
                );
              })()}
              {(() => {
                const flag = getSectionFlag(draftFlags, PLAN_REVIEW_SECTIONS[9]);
                return (
                  <div
                    className={`flex flex-col gap-2 ${
                      flag ? 'rounded-md border border-error/60 bg-error-container/15 p-3' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-label text-label-md text-light-on-surface">Tarea de seguimiento</span>
                      <SectionFlagBanner
                        flag={flag}
                        isReviewer={isCoordinatorReviewer}
                        onQuickToggle={() => handleQuickToggleSection(PLAN_REVIEW_SECTIONS[9])}
                      />
                    </div>
                    <textarea
                      rows={3}
                      aria-label="Tarea de seguimiento"
                      readOnly={!isEditable}
                      value={draft.tareas}
                      onChange={(e) => updateField('tareas', e.target.value)}
                      className="w-full rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md read-only:bg-light-surface-container-low/60"
                    />
                  </div>
                );
              })()}
            </div>
          </section>

          {/* Panel lateral derecho: Revisión (Coordinador) o Ajustes curriculares (Docente) */}
          {isCoordinatorReviewer ? (
            <CoordinatorReviewPanel
              resourceId={draft.id}
              entityType="planificacion"
              resourceTitle={draft.titulo}
              estado={draft.estado}
              sectionOptions={PLAN_REVIEW_SECTIONS}
              initialFlags={draftFlags}
              reviewComment={draft.reviewComment}
              reviewedBy={draft.reviewedBy}
              onSyncDraftFlags={(flags) => {
                setDraftFlags(flags);
                setDraft((prev) => ({ ...prev, seccionesPorCorregir: flags }));
              }}
            />
          ) : (
            <aside
              aria-label="Herramientas de ajuste curricular"
              className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-6 flex flex-col gap-4 no-print"
            >
              <header className="flex items-center gap-2 pb-3 border-b border-light-outline-variant/40">
                <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
                  fact_check
                </span>
                <h2 className="font-title text-title-md text-light-on-surface">Ajustes curriculares</h2>
              </header>

              <p className="font-body text-body-sm text-light-on-surface-variant">
                {isEditable
                  ? 'Refina cualquier sección manteniendo el formato oficial del centro:'
                  : 'Las herramientas de edición solo están habilitadas para borradores propios.'}
              </p>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={!isEditable || refiningAction !== null}
                  onClick={() => void handleRefine('mejorar')}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-light-outline-variant/70 bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-lg text-light-on-surface transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                    {refiningAction === 'mejorar' ? 'progress_activity' : 'spellcheck'}
                  </span>
                  <span>{refiningAction === 'mejorar' ? 'Mejorando...' : 'Mejorar'}</span>
                </button>
                <button
                  type="button"
                  disabled={!isEditable || refiningAction !== null}
                  onClick={() => void handleRefine('simplificar')}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-light-outline-variant/70 bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-lg text-light-on-surface transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                    {refiningAction === 'simplificar' ? 'progress_activity' : 'compress'}
                  </span>
                  <span>{refiningAction === 'simplificar' ? 'Simplificando...' : 'Simplificar'}</span>
                </button>
                <button
                  type="button"
                  disabled={!isEditable || refiningAction !== null}
                  onClick={() => void handleRefine('adaptar_niveles')}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded border border-light-outline-variant/70 bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-md text-light-on-surface transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px] text-light-primary shrink-0" aria-hidden="true">
                    {refiningAction === 'adaptar_niveles' ? 'progress_activity' : 'diversity_3'}
                  </span>
                  <span>{refiningAction === 'adaptar_niveles' ? 'Adaptando...' : 'Adaptar para distintos niveles'}</span>
                </button>
                <button
                  type="button"
                  disabled={!isEditable || refiningAction !== null}
                  onClick={() => void handleRefine('agregar_actividad')}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded border border-light-outline-variant/70 bg-light-surface-container-lowest hover:border-light-primary hover:bg-light-surface-container-low text-left font-label text-label-md text-light-on-surface transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px] text-light-primary shrink-0" aria-hidden="true">
                    {refiningAction === 'agregar_actividad' ? 'progress_activity' : 'add_circle_outline'}
                  </span>
                  <span>{refiningAction === 'agregar_actividad' ? 'Agregando...' : 'Agregar actividad'}</span>
                </button>
                <button
                  type="button"
                  disabled={!isEditable || refiningAction !== null}
                  onClick={() => void handleRefine('revisar_cumplimiento')}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded border border-success/40 bg-success-container/60 hover:bg-success-container text-left font-label text-label-md text-on-success-container transition-colors disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                    {refiningAction === 'revisar_cumplimiento' ? 'progress_activity' : 'fact_check'}
                  </span>
                  <span>{refiningAction === 'revisar_cumplimiento' ? 'Revisando...' : 'Revisar cumplimiento'}</span>
                </button>
              </div>

              {isEditable && (
                <div className="pt-3 border-t border-light-outline-variant/40 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => archiveDialogRef.current?.showModal()}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded text-light-error hover:bg-light-error-container/50 font-label text-label-md"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">archive</span>
                    <span>Archivar planificación</span>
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
          id={draft.id}
          institutionId={draft.institutionId}
          autor={draft.autor}
          createdAtLabel={draft.createdAtLabel}
          updatedAtLabel={draft.actualizado}
          estado={draft.estado}
          historialBasico={draft.historialBasico}
          entityType="planificacion"
          defaultOpen={isReturnedForChangesStatus(draft.estado)}
        />
      </div>

      {/* Diálogo de confirmación antes de archivar */}
      <dialog
        ref={archiveDialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="plan-archive-dialog-title"
        className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-6 shadow-xl max-w-md w-full backdrop:bg-light-inverse-surface/40 m-auto"
      >
        <header className="flex items-start gap-3 mb-4">
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">archive</span>
          </span>
          <div>
            <h2 id="plan-archive-dialog-title" className="font-title text-title-lg text-light-on-surface">
              ¿Archivar esta planificación?
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Se moverá al archivo de la biblioteca institucional. Podrás restaurarla en cualquier momento.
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
              archivePlan(draft.id);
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
