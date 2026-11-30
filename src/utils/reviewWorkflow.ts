import {
  ResourceStatus,
  ScreenId,
  SectionCorrectionFlag,
  TeacherNotification,
} from '../types';

export const INSTITUTIONAL_WORKFLOW_STATES: ResourceStatus[] = [
  'Borrador',
  'Pendiente de revisión',
  'Devuelto para cambios',
  'Aprobado',
  'Archivado',
];

export const PLAN_REVIEW_SECTIONS = [
  'Título y duración',
  'Objetivos de aprendizaje',
  'Competencias clave',
  'Materiales requeridos',
  'Introducción y activación',
  'Actividades principales',
  'Actividades diferenciadas (DUA)',
  'Evaluación de la sesión',
  'Criterios de logro',
  'Tarea de seguimiento',
] as const;

export const EVALUATION_REVIEW_SECTIONS = [
  'Instrucciones para estudiantes',
  'Preguntas y opciones',
  'Clave de respuestas del docente',
  'Criterios generales de corrección',
  'Rúbrica editable',
] as const;

export const MATERIAL_REVIEW_SECTIONS = [
  'Título del material adaptado',
  'Texto y secciones adaptadas',
  'Nivel lector y tipo de adaptación',
  'Nota pedagógica docente',
] as const;

export function isPendingReviewStatus(estado: ResourceStatus | string | undefined): boolean {
  return estado === 'Pendiente de revisión' || estado === 'En revisión';
}

export function isReturnedForChangesStatus(estado: ResourceStatus | string | undefined): boolean {
  return estado === 'Devuelto para cambios';
}

export function sanitizeSectionFlags(
  flags: SectionCorrectionFlag[] | undefined,
  fallbackAutor = 'Coordinación Académica',
  fallbackFecha = 'Hoy'
): SectionCorrectionFlag[] {
  if (!Array.isArray(flags)) return [];
  const seen = new Set<string>();
  const cleaned: SectionCorrectionFlag[] = [];

  for (const item of flags) {
    if (!item || typeof item !== 'object') continue;
    const seccion = String(item.seccion || '').trim().slice(0, 120);
    if (!seccion || seen.has(seccion.toLowerCase())) continue;
    seen.add(seccion.toLowerCase());

    const entry: SectionCorrectionFlag = { seccion };
    const nota = typeof item.nota === 'string' ? item.nota.trim().slice(0, 400) : '';
    const autor = typeof item.autor === 'string' ? item.autor.trim().slice(0, 100) : fallbackAutor.slice(0, 100);
    const fecha = typeof item.fecha === 'string' ? item.fecha.trim().slice(0, 40) : fallbackFecha.slice(0, 40);

    if (nota) entry.nota = nota;
    if (autor) entry.autor = autor;
    if (fecha) entry.fecha = fecha;

    cleaned.push(entry);
    if (cleaned.length >= 20) break;
  }

  return cleaned;
}

export function toggleSectionFlag(
  current: SectionCorrectionFlag[] | undefined,
  seccion: string,
  nota?: string,
  autor = 'Coordinación Académica',
  fecha = 'Hoy'
): SectionCorrectionFlag[] {
  const list = Array.isArray(current) ? [...current] : [];
  const idx = list.findIndex((f) => f.seccion.toLowerCase() === seccion.toLowerCase());
  if (idx >= 0) {
    list.splice(idx, 1);
    return sanitizeSectionFlags(list, autor, fecha);
  }
  list.push({
    seccion,
    nota: nota?.trim() || undefined,
    autor,
    fecha,
  });
  return sanitizeSectionFlags(list, autor, fecha);
}

export function updateSectionFlagNote(
  current: SectionCorrectionFlag[] | undefined,
  seccion: string,
  nota: string,
  autor = 'Coordinación Académica',
  fecha = 'Hoy'
): SectionCorrectionFlag[] {
  const list = Array.isArray(current) ? [...current] : [];
  const idx = list.findIndex((f) => f.seccion.toLowerCase() === seccion.toLowerCase());
  if (idx >= 0) {
    list[idx] = { ...list[idx], nota: nota.trim() || undefined, autor, fecha };
  } else {
    list.push({ seccion, nota: nota.trim() || undefined, autor, fecha });
  }
  return sanitizeSectionFlags(list, autor, fecha);
}

export function getSectionFlag(
  flags: SectionCorrectionFlag[] | undefined,
  seccion: string
): SectionCorrectionFlag | undefined {
  if (!Array.isArray(flags)) return undefined;
  return flags.find((f) => f.seccion.toLowerCase() === seccion.toLowerCase());
}

export function buildTeacherNotification(params: {
  id: string;
  institutionId: string;
  recipientUid: string;
  recipientName: string;
  actorUid: string;
  actorName: string;
  resourceId: string;
  resourceType: TeacherNotification['resourceType'];
  resourceTitle: string;
  targetScreen: 'plan-editor' | 'evaluation-viewer' | 'material-adapter';
  decision: 'aprobado' | 'devuelto';
  comment?: string;
  flaggedSectionsCount: number;
  createdAtLabel: string;
}): TeacherNotification {
  const newStatus: ResourceStatus =
    params.decision === 'aprobado' ? 'Aprobado' : 'Devuelto para cambios';
  const defaultMsg =
    params.decision === 'aprobado'
      ? `Tu ${params.resourceType.toLowerCase()} «${params.resourceTitle}» fue aprobada por ${params.actorName}.`
      : `Tu ${params.resourceType.toLowerCase()} «${params.resourceTitle}» fue devuelta para cambios por ${params.actorName}${
          params.flaggedSectionsCount > 0
            ? ` (${params.flaggedSectionsCount} ${
                params.flaggedSectionsCount === 1 ? 'sección marcada' : 'secciones marcadas'
              })`
            : ''
        }.`;

  const message = params.comment?.trim()
    ? `${defaultMsg} Observación: «${params.comment.trim()}»`
    : defaultMsg;

  return {
    id: params.id,
    institutionId: params.institutionId,
    recipientUid: params.recipientUid,
    recipientName: params.recipientName,
    actorUid: params.actorUid,
    actorName: params.actorName,
    resourceId: params.resourceId,
    resourceType: params.resourceType,
    resourceTitle: params.resourceTitle,
    targetScreen: params.targetScreen,
    decision: params.decision,
    newStatus,
    message: message.slice(0, 1000),
    flaggedSectionsCount: Math.min(20, Math.max(0, params.flaggedSectionsCount)),
    leida: false,
    createdAtLabel: params.createdAtLabel,
  };
}

export function getNotificationTargetOpts(notification: TeacherNotification): {
  screen: ScreenId;
  opts: { planId?: string; evalId?: string; adaptationId?: string };
} {
  if (notification.targetScreen === 'plan-editor') {
    return { screen: 'plan-editor', opts: { planId: notification.resourceId } };
  }
  if (notification.targetScreen === 'evaluation-viewer') {
    return { screen: 'evaluation-viewer', opts: { evalId: notification.resourceId } };
  }
  return { screen: 'material-adapter', opts: { adaptationId: notification.resourceId } };
}
