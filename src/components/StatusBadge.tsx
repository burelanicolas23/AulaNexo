import React from 'react';
import { ResourceStatus } from '../types';

interface StatusBadgeProps {
  status: ResourceStatus;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  if (status === 'Aprobado') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-md shrink-0 whitespace-nowrap">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">check_circle</span>
        <span>Aprobado</span>
      </span>
    );
  }
  if (status === 'Pendiente de revisión') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-md shrink-0 whitespace-nowrap">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">pending_actions</span>
        <span>Pendiente de revisión</span>
      </span>
    );
  }
  if (status === 'En revisión') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-md shrink-0 whitespace-nowrap">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
        <span>En revisión</span>
      </span>
    );
  }
  if (status === 'Devuelto para cambios') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-md shrink-0 whitespace-nowrap">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">assignment_return</span>
        <span>Devuelto para cambios</span>
      </span>
    );
  }
  if (status === 'Borrador') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant/60 font-label text-label-md shrink-0 whitespace-nowrap">
        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">edit_note</span>
        <span>Borrador</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-md shrink-0 whitespace-nowrap">
      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">inventory_2</span>
      <span>Archivado</span>
    </span>
  );
};
