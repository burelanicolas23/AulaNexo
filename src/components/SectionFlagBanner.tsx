import React from 'react';
import { SectionCorrectionFlag } from '../types';

interface SectionFlagBannerProps {
  flag?: SectionCorrectionFlag;
  isReviewer?: boolean;
  onQuickToggle?: () => void;
}

export const SectionFlagBanner: React.FC<SectionFlagBannerProps> = ({
  flag,
  isReviewer = false,
  onQuickToggle,
}) => {
  if (!flag && !isReviewer) return null;

  if (!flag && isReviewer && onQuickToggle) {
    return (
      <button
        type="button"
        onClick={onQuickToggle}
        className="no-print inline-flex items-center gap-1 px-2 py-1 rounded text-light-on-surface-variant hover:text-on-warning-container hover:bg-warning-container/40 border border-light-outline-variant/60 font-label text-label-sm transition-colors"
      >
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">flag</span>
        <span>Marcar para corregir</span>
      </button>
    );
  }

  if (!flag) return null;

  return (
    <div className="rounded bg-error-container/70 border border-error/40 px-3 py-2 flex flex-wrap items-start justify-between gap-2">
      <div className="flex items-start gap-2 min-w-0">
        <span
          className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5"
          aria-hidden="true"
        >
          flag
        </span>
        <div className="min-w-0">
          <p className="font-label text-label-md text-on-error-container">
            Sección marcada para corregir{flag.autor ? ` · ${flag.autor}` : ''}
            {flag.fecha ? ` (${flag.fecha})` : ''}
          </p>
          {flag.nota && (
            <p className="font-body text-body-sm text-on-error-container/90 mt-0.5">{flag.nota}</p>
          )}
        </div>
      </div>
      {isReviewer && onQuickToggle && (
        <button
          type="button"
          onClick={onQuickToggle}
          className="no-print px-2 py-1 rounded bg-light-surface-container-lowest text-on-error-container border border-error/30 font-label text-label-sm hover:bg-light-surface-container-low shrink-0"
        >
          Quitar marca
        </button>
      )}
    </div>
  );
};
