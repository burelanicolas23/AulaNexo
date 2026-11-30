import React, { useEffect, useRef, useState } from 'react';
import { useAulaNexo } from '../context/AulaNexoContext';
import { ResourceStatus, SectionCorrectionFlag } from '../types';
import { scanTextsForStudentPii } from '../utils/piiValidation';
import { sanitizeSectionFlags, toggleSectionFlag, updateSectionFlagNote } from '../utils/reviewWorkflow';
import { StatusBadge } from './StatusBadge';

interface CoordinatorReviewPanelProps {
  resourceId: string;
  entityType: 'planificacion' | 'evaluacion' | 'material';
  resourceTitle: string;
  estado: ResourceStatus;
  sectionOptions: readonly string[];
  initialFlags?: SectionCorrectionFlag[];
  reviewComment?: string;
  reviewedBy?: string;
  onSyncDraftFlags?: (flags: SectionCorrectionFlag[]) => void;
}

export const CoordinatorReviewPanel: React.FC<CoordinatorReviewPanelProps> = ({
  resourceId,
  entityType,
  resourceTitle,
  estado,
  sectionOptions,
  initialFlags,
  reviewComment,
  reviewedBy,
  onSyncDraftFlags,
}) => {
  const { user, versionHistory, reviewComments, approveReview, returnReview, commentReview } =
    useAulaNexo();

  const [draftFlags, setDraftFlags] = useState<SectionCorrectionFlag[]>(() =>
    sanitizeSectionFlags(initialFlags)
  );
  const [commentText, setCommentText] = useState('');
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const actionLockRef = useRef(false);

  useEffect(() => {
    setDraftFlags(sanitizeSectionFlags(initialFlags));
    setErrorNotice(null);
  }, [resourceId, initialFlags]);

  const matchingVersions = versionHistory.filter(
    (v) => v.entityId === resourceId && v.entityType === entityType
  );
  const matchingComments = reviewComments.filter((c) => c.targetId === resourceId);

  const handleToggleSection = (sec: string) => {
    const next = toggleSectionFlag(draftFlags, sec, undefined, user.name, 'Hoy');
    setDraftFlags(next);
    onSyncDraftFlags?.(next);
  };

  const handleNoteChange = (sec: string, nota: string) => {
    const next = updateSectionFlagNote(draftFlags, sec, nota, user.name, 'Hoy');
    setDraftFlags(next);
    onSyncDraftFlags?.(next);
  };

  const validateReviewInputs = (): boolean => {
    const pii = scanTextsForStudentPii([
      commentText,
      ...draftFlags.map((f) => f.nota || ''),
    ]);
    if (pii) {
      setFeedbackNotice(null);
      setErrorNotice(pii);
      return false;
    }
    setErrorNotice(null);
    return true;
  };

  const runWithLock = (fn: () => void) => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    try {
      fn();
    } finally {
      window.setTimeout(() => {
        actionLockRef.current = false;
      }, 350);
    }
  };

  const handleSaveCommentAndFlags = () => {
    if (!validateReviewInputs()) return;
    runWithLock(() => {
      const text =
        commentText.trim() ||
        (draftFlags.length > 0
          ? `Secciones marcadas para corregir: ${draftFlags.map((f) => f.seccion).join(', ')}.`
          : 'Revisión en curso sin observaciones adicionales.');
      commentReview(resourceId, text, draftFlags);
      setCommentText('');
      setFeedbackNotice('Comentarios y marcas guardados en el historial de revisión.');
    });
  };

  const handleReturn = () => {
    if (!validateReviewInputs()) return;
    runWithLock(() => {
      const text =
        commentText.trim() ||
        (draftFlags.length > 0
          ? `Revisar las secciones marcadas: ${draftFlags.map((f) => f.seccion).join(', ')}.`
          : 'Por favor revisa las observaciones de Coordinación antes de reenviar.');
      returnReview(resourceId, text, draftFlags);
      setCommentText('');
      setFeedbackNotice('Material devuelto para cambios. El docente recibió una notificación.');
    });
  };

  const handleApprove = () => {
    if (!validateReviewInputs()) return;
    runWithLock(() => {
      approveReview(
        resourceId,
        commentText.trim() || 'Validado y aprobado conforme a los criterios institucionales.'
      );
      setDraftFlags([]);
      onSyncDraftFlags?.([]);
      setCommentText('');
      setFeedbackNotice('Material aprobado. El docente recibió una notificación.');
    });
  };

  return (
    <section
      aria-label="Panel de revisión institucional"
      className="no-print bg-light-surface-container-lowest rounded-md border border-light-secondary/40 shadow-sm p-5 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="font-label text-label-sm uppercase tracking-wider text-light-secondary block">
            Flujo de revisión institucional · Coordinación
          </span>
          <h2 className="font-title text-title-md text-light-on-surface mt-0.5">
            Revisión de «{resourceTitle}»
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={estado} />
          <button
            type="button"
            onClick={() => setShowVersionHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-surface-container-low text-light-on-surface border border-light-outline-variant/60 hover:bg-light-surface-container font-label text-label-md"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              history
            </span>
            <span>
              Historial de versiones ({matchingVersions.length})
            </span>
          </button>
        </div>
      </div>

      {reviewComment && (
        <div className="rounded bg-light-surface-container-low border border-light-outline-variant/50 px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
          <strong className="text-light-on-surface">
            Última observación{reviewedBy ? ` (${reviewedBy})` : ''}:
          </strong>{' '}
          «{reviewComment}»
        </div>
      )}

      {showVersionHistory && (
        <div className="rounded border border-light-outline-variant/60 bg-light-surface-container-low/50 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-label text-label-md text-light-on-surface">
              Historial de versiones y trazabilidad
            </h3>
            <button
              type="button"
              onClick={() => setShowVersionHistory(false)}
              className="font-label text-label-sm text-light-primary hover:underline"
            >
              Ocultar
            </button>
          </div>
          {matchingVersions.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Versión inicial v1 registrada al crear el material.
            </p>
          ) : (
            <ul className="divide-y divide-light-outline-variant/40">
              {matchingVersions.map((v) => (
                <li key={v.id} className="py-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-sm font-semibold text-light-primary">
                        v{v.versionNumber}
                      </span>
                      <span className="font-label text-label-sm text-light-on-surface">
                        {v.authorName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                        {v.estado}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      {v.changeSummary}
                    </p>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant shrink-0">
                    {v.updatedAtLabel}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Marcado de secciones por corregir */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-label-md text-light-on-surface">
            Marcar secciones para corregir ({draftFlags.length} seleccionadas)
          </span>
          {draftFlags.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDraftFlags([]);
                onSyncDraftFlags?.([]);
              }}
              className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
            >
              Limpiar marcas
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {sectionOptions.map((sec) => {
            const flag = draftFlags.find((f) => f.seccion.toLowerCase() === sec.toLowerCase());
            const checked = Boolean(flag);
            return (
              <div
                key={sec}
                className={`rounded border p-2.5 flex flex-col gap-2 transition-colors ${
                  checked
                    ? 'border-error/50 bg-error-container/30'
                    : 'border-light-outline-variant/50 bg-light-surface-container-low/30'
                }`}
              >
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleSection(sec)}
                    className="rounded border-light-outline text-light-primary focus:ring-light-primary"
                  />
                  <span className="font-label text-label-md text-light-on-surface">{sec}</span>
                </label>
                {checked && (
                  <input
                    type="text"
                    value={flag?.nota || ''}
                    onChange={(e) => handleNoteChange(sec, e.target.value)}
                    placeholder="Indicación breve para esta sección (opcional)..."
                    className="w-full px-2.5 py-1.5 rounded bg-light-surface-container-lowest border border-light-outline-variant text-body-sm text-light-on-surface focus:outline-none focus:border-light-primary"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Comentario y botones de decisión */}
      <div className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant/40">
        <label className="flex flex-col gap-1.5">
          <span className="font-label text-label-md text-light-on-surface">
            Comentario de revisión para el docente
          </span>
          <textarea
            rows={2}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Escribe observaciones pedagógicas o indicaciones concretas..."
            className="w-full px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant text-body-md text-light-on-surface focus:outline-none focus:border-light-primary"
          />
        </label>

        {errorNotice && (
          <p
            role="alert"
            className="font-body text-body-sm text-light-on-error-container bg-light-error-container px-3 py-2 rounded"
          >
            {errorNotice}
          </p>
        )}

        {feedbackNotice && (
          <p className="font-body text-body-sm text-on-success-container bg-success-container px-3 py-2 rounded">
            {feedbackNotice}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {matchingComments.length} comentarios registrados en este recurso.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveCommentAndFlags}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-surface-container-lowest text-light-on-surface border border-light-outline hover:bg-light-surface-container-low font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add_comment
              </span>
              <span>Guardar comentario y marcas</span>
            </button>
            <button
              type="button"
              onClick={handleReturn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-error-container text-on-error-container hover:opacity-90 font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                assignment_return
              </span>
              <span>Devolver para cambios</span>
            </button>
            <button
              type="button"
              onClick={handleApprove}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary hover:opacity-90 font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                check_circle
              </span>
              <span>Aprobar material</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
