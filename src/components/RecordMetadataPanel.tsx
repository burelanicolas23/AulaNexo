import React from 'react';
import { useAulaNexo } from '../context/AulaNexoContext';
import { BasicHistoryItem, ResourceStatus } from '../types';

interface RecordMetadataPanelProps {
  id: string;
  institutionId: string;
  autor: string;
  createdAtLabel: string;
  updatedAtLabel: string;
  estado: ResourceStatus | string;
  historialBasico: BasicHistoryItem[];
  entityType: 'planificacion' | 'evaluacion' | 'rubrica' | 'material';
  rubricId?: string;
  defaultOpen?: boolean;
}

export const RecordMetadataPanel: React.FC<RecordMetadataPanelProps> = ({
  id,
  institutionId,
  autor,
  createdAtLabel,
  updatedAtLabel,
  estado,
  historialBasico,
  entityType,
  rubricId,
  defaultOpen = false,
}) => {
  const { activeInstitution, reviewComments, versionHistory } = useAulaNexo();

  const matchingComments = reviewComments.filter((c) => c.targetId === id);
  const matchingVersions = versionHistory.filter(
    (v) => v.entityId === id && (v.entityType === entityType || (rubricId && v.entityId === rubricId))
  );

  return (
    <details
      open={defaultOpen || undefined}
      className="bg-light-surface-container-lowest rounded-md border border-light-outline-variant/60 shadow-sm p-4 no-print"
    >
      <summary className="cursor-pointer select-none flex flex-wrap items-center justify-between gap-2 font-label text-label-md text-light-on-surface">
        <span className="inline-flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
            history_edu
          </span>
          <span>Ficha del registro, comentarios de revisión e historial de versiones</span>
        </span>
        <span className="font-mono text-mono-sm text-light-on-surface-variant">
          ID: {id} · {matchingVersions.length} {matchingVersions.length === 1 ? 'versión' : 'versiones'}
        </span>
      </summary>

      <div className="mt-4 pt-4 border-t border-light-outline-variant/40 flex flex-col gap-4">
        <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-body-sm">
          <div>
            <dt className="font-label text-label-sm text-light-on-surface-variant">Identificador</dt>
            <dd className="font-mono text-mono-sm text-light-on-surface truncate" title={id}>{id}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-light-on-surface-variant">Institución</dt>
            <dd className="text-light-on-surface truncate">
              {institutionId === activeInstitution.id ? activeInstitution.nombre : institutionId}
            </dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-light-on-surface-variant">Autor</dt>
            <dd className="text-light-on-surface truncate">{autor}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-light-on-surface-variant">Creación</dt>
            <dd className="text-light-on-surface tabular-nums">{createdAtLabel || 'Hoy'}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-light-on-surface-variant">Modificación</dt>
            <dd className="text-light-on-surface tabular-nums">{updatedAtLabel || 'Hoy'}</dd>
          </div>
          <div>
            <dt className="font-label text-label-sm text-light-on-surface-variant">Estado</dt>
            <dd className="font-medium text-light-on-surface">{estado}</dd>
          </div>
        </dl>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded border border-light-outline-variant/50 bg-light-surface-container-low/40 p-3 flex flex-col gap-2">
            <h3 className="font-label text-label-md text-light-on-surface">Historial básico</h3>
            <ul className="flex flex-col gap-1.5 font-body text-body-sm text-light-on-surface-variant">
              {(historialBasico || []).map((h, idx) => (
                <li key={idx} className="flex items-start justify-between gap-2">
                  <span>
                    <strong className="text-light-on-surface">{h.autor}:</strong> {h.accion}
                  </span>
                  <span className="font-mono text-mono-sm shrink-0">{h.fecha}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded border border-light-outline-variant/50 bg-light-surface-container-low/40 p-3 flex flex-col gap-2">
            <h3 className="font-label text-label-md text-light-on-surface">
              Comentarios de revisión ({matchingComments.length})
            </h3>
            {matchingComments.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Sin observaciones registradas hasta el momento.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5 font-body text-body-sm text-light-on-surface-variant">
                {matchingComments.map((c) => (
                  <li key={c.id}>
                    <strong className="text-light-on-surface">{c.autor}:</strong> «{c.texto}»{' '}
                    <span className="font-mono text-mono-sm">({c.accion} · {c.fecha})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded border border-light-outline-variant/50 bg-light-surface-container-low/40 p-3 flex flex-col gap-2">
            <h3 className="font-label text-label-md text-light-on-surface">
              Versiones guardadas ({matchingVersions.length})
            </h3>
            {matchingVersions.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Versión inicial v1 vigente.
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5 font-body text-body-sm text-light-on-surface-variant">
                {matchingVersions.slice(0, 5).map((v) => (
                  <li key={v.id} className="flex items-start justify-between gap-2">
                    <span>
                      <strong className="font-mono text-mono-sm text-light-primary">v{v.versionNumber}</strong>{' '}
                      {v.changeSummary}
                    </span>
                    <span className="font-mono text-mono-sm shrink-0">{v.updatedAtLabel}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </details>
  );
};
