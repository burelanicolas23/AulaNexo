import React from 'react';
import { AppliedRuleNotice, ReviewRequirementNotice } from '../types';
import { INSTITUTIONAL_RULES_DISCLAIMER } from '../utils/institutionalRulesCompliance';

interface InstitutionalRulesComplianceCardProps {
  reglasConsideradas?: AppliedRuleNotice[];
  requisitosRevision?: ReviewRequirementNotice[];
  compact?: boolean;
  title?: string;
}

const ORIGIN_LABELS: Record<AppliedRuleNotice['origen'], string> = {
  regla: 'Regla escrita',
  campo_obligatorio: 'Campo obligatorio',
  formato: 'Formato',
  plantilla: 'Plantilla',
  documento: 'Doc. referencia',
};

export const InstitutionalRulesComplianceCard: React.FC<InstitutionalRulesComplianceCardProps> = ({
  reglasConsideradas = [],
  requisitosRevision = [],
  compact = false,
  title = 'Criterios institucionales aplicados',
}) => {
  return (
    <section
      aria-label={title}
      className={`bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm flex flex-col gap-4 no-print ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-light-outline-variant/40">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[20px] text-light-primary" aria-hidden="true">
            policy
          </span>
          <h2 className="font-title text-title-md text-light-on-surface">{title}</h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm tabular-nums">
            {reglasConsideradas.length} considerada(s)
          </span>
          {requisitosRevision.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums">
              {requisitosRevision.length} para revisión
            </span>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Reglas institucionales consideradas */}
        <div className="flex flex-col gap-2">
          <h3 className="font-label text-label-md text-light-on-surface flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-success" aria-hidden="true">
              check_circle
            </span>
            <span>Reglas institucionales consideradas</span>
          </h3>
          {reglasConsideradas.length === 0 ? (
            <p className="p-3 rounded bg-light-surface-container-low/70 border border-light-outline-variant/40 font-body text-body-sm text-light-on-surface-variant">
              Ninguna regla o requisito institucional estaba activo en el momento de generar este recurso.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {reglasConsideradas.map((item) => (
                <li
                  key={item.id}
                  className="p-2.5 rounded bg-light-surface-container-low/70 border border-light-outline-variant/40 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-label text-label-md text-light-on-surface">{item.nombre}</span>
                    <span className="px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                      {ORIGIN_LABELS[item.origen]}
                    </span>
                  </div>
                  {item.detalle && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">{item.detalle}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Requisitos que requieren revisión */}
        <div className="flex flex-col gap-2">
          <h3 className="font-label text-label-md text-light-on-surface flex items-center gap-1.5">
            <span
              className={`material-symbols-outlined text-[16px] ${
                requisitosRevision.length > 0 ? 'text-on-warning-container' : 'text-success'
              }`}
              aria-hidden="true"
            >
              {requisitosRevision.length > 0 ? 'fact_check' : 'verified'}
            </span>
            <span>Requisitos que requieren revisión</span>
          </h3>
          {requisitosRevision.length === 0 ? (
            <p className="p-3 rounded bg-light-surface-container-low/70 border border-light-outline-variant/40 font-body text-body-sm text-light-on-surface-variant">
              No hay requisitos adicionales marcados para revisión.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {requisitosRevision.map((req) => (
                <li
                  key={req.id}
                  className="p-2.5 rounded bg-warning-container/60 border border-warning/40 text-on-warning-container flex flex-col gap-0.5"
                >
                  <span className="font-label text-label-md">{req.titulo}</span>
                  <span className="font-body text-body-sm">{req.motivo}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="pt-2.5 border-t border-light-outline-variant/40 font-body text-body-sm text-light-on-surface-variant flex items-start gap-2">
        <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">
          info
        </span>
        <span>{INSTITUTIONAL_RULES_DISCLAIMER}</span>
      </p>
    </section>
  );
};
