export type ScreenId =
  | 'login'
  | 'dashboard'
  | 'planner-wizard'
  | 'plan-editor'
  | 'evaluation-creator'
  | 'evaluation-viewer'
  | 'material-adapter'
  | 'library'
  | 'coordination'
  | 'system-states'
  | 'privacy';

export type UserRole = 'docente' | 'coordinador' | 'administrador';

export type AuthSessionStatus = 'loading' | 'authenticated' | 'signed_out';

export type ResourceStatus =
  | 'Aprobado'
  | 'En revisión'
  | 'Pendiente de revisión'
  | 'Devuelto para cambios'
  | 'Borrador'
  | 'Archivado';

export interface SectionCorrectionFlag {
  seccion: string;
  nota?: string;
  autor?: string;
  fecha?: string;
}

export type AdminEntityStatus = 'Activo' | 'Inactivo';

export type UserStatus = 'Activo' | 'Suspendido';

export type ResourceType =
  | 'Planificación'
  | 'Evaluación'
  | 'Material adaptado'
  | 'Plantilla'
  | 'Documento curricular'
  | 'Rúbrica';

export interface BasicHistoryItem {
  fecha: string;
  autor: string;
  accion: string;
}

export interface BaseEntityMetadata {
  id: string;
  institutionId: string;
  authorUid: string;
  authorName: string;
  createdAtLabel: string;
  updatedAtLabel: string;
  historialBasico: BasicHistoryItem[];
}

export interface InstitutionEntry extends BaseEntityMetadata {
  nombre: string;
  codigo: string;
  ciudad: string;
  etapas: string;
  anioAcademico: string;
  estado: AdminEntityStatus;
}

export interface UserProfile {
  uid: string;
  institutionId: string;
  name: string;
  initials: string;
  departmentOrRole: string;
  email: string;
  role: UserRole;
  active: boolean;
  emailVerified: boolean;
}

export interface ManagedUserEntry {
  id: string;
  uid: string;
  institutionId: string;
  authorUid: string;
  authorName: string;
  displayName: string;
  initials: string;
  departmentOrRole: string;
  email?: string;
  role: UserRole;
  active: boolean;
  estado: UserStatus;
  createdAtLabel: string;
  updatedAtLabel: string;
  historialBasico: BasicHistoryItem[];
  generados?: number;
}

export interface CourseEntry extends BaseEntityMetadata {
  nombre: string;
  etapa: string;
  grupo: string;
  active: boolean;
  estado: AdminEntityStatus;
}

export interface SubjectEntry extends BaseEntityMetadata {
  codigo: string;
  nombre: string;
  departamento: string;
  etapa: string;
  active: boolean;
  estado: AdminEntityStatus;
}

export interface ReviewComment {
  id: string;
  institutionId: string;
  authorUid: string;
  autor: string;
  rol: UserRole;
  targetCollection: 'lessonPlans' | 'evaluations' | 'rubrics' | 'materials';
  targetId: string;
  targetOwnerUid: string;
  targetTitle: string;
  texto: string;
  fecha: string;
  accion: 'comentario' | 'devuelto' | 'aprobado';
  seccionesPorCorregir?: SectionCorrectionFlag[];
  estado: 'Activo' | 'Resuelto';
  createdAtLabel: string;
  updatedAtLabel: string;
  historialBasico: BasicHistoryItem[];
}

export type RuleScope = 'planificacion' | 'evaluacion' | 'material' | 'general';

export interface AppliedRuleNotice {
  id: string;
  nombre: string;
  origen: 'regla' | 'campo_obligatorio' | 'formato' | 'plantilla' | 'documento';
  detalle: string;
}

export interface ReviewRequirementNotice {
  id: string;
  titulo: string;
  motivo: string;
}

export interface ReferenceDocumentEntry {
  id: string;
  institutionId: string;
  titulo: string;
  curso: string;
  archivoNombre?: string;
  resumen?: string;
  autor: string;
  ownerUid?: string;
  estado: ResourceStatus;
  activo: boolean;
  createdAtLabel?: string;
  actualizado: string;
  historialBasico?: BasicHistoryItem[];
}

export interface LessonPlan {
  id: string;
  institutionId: string;
  authorUid: string;
  authorName: string;
  titulo: string;
  curso: string;
  asignatura: string;
  nivel: string;
  plantilla: string;
  tiempoEstimado: string;
  objetivos: string;
  competencias: string;
  materiales: string;
  introduccion: string;
  actividadesPrincipales: string;
  actividadesDiferenciadas: string;
  evaluacion?: string;
  criteriosEvaluacion: string;
  criteriosLogro?: string;
  tareas: string;
  estado: ResourceStatus;
  cumplimiento: number;
  autor: string;
  ownerUid?: string;
  reviewComment?: string;
  reviewedBy?: string;
  seccionesPorCorregir?: SectionCorrectionFlag[];
  comentariosRevision?: ReviewComment[];
  reglasConsideradas?: AppliedRuleNotice[];
  requisitosRevision?: ReviewRequirementNotice[];
  createdAtLabel: string;
  actualizado: string;
  historialBasico: BasicHistoryItem[];
}

export interface EvaluationQuestion {
  tipo: string;
  nivelCognitivo: string;
  dificultad: string;
  enunciado: string;
  opciones: string[];
  respuestaCorrecta: string;
  criterioAsociado: string;
  explicacionDocente: string;
  puntos: number;
}

export interface RubricRow {
  criterio: string;
  excelente: string;
  adecuado: string;
  enProceso: string;
}

export interface RubricEntity extends BaseEntityMetadata {
  ownerUid: string;
  titulo: string;
  evaluationId?: string;
  asignatura: string;
  curso: string;
  criterios: RubricRow[];
  estado: ResourceStatus;
}

export interface Evaluation {
  id: string;
  institutionId: string;
  authorUid: string;
  authorName: string;
  titulo: string;
  tipo: string;
  asignatura: string;
  curso: string;
  tema: string;
  objetivoAprendizaje?: string;
  instruccionesEstudiantes?: string;
  criteriosCorreccion?: string;
  dificultad: string;
  tiempoEstimado: string;
  nivelesCognitivos: string;
  preguntas: EvaluationQuestion[];
  rubricId?: string;
  rubrica: RubricRow[];
  estado: ResourceStatus;
  autor: string;
  ownerUid?: string;
  reviewComment?: string;
  reviewedBy?: string;
  seccionesPorCorregir?: SectionCorrectionFlag[];
  comentariosRevision?: ReviewComment[];
  reglasConsideradas?: AppliedRuleNotice[];
  requisitosRevision?: ReviewRequirementNotice[];
  createdAtLabel: string;
  actualizado: string;
  historialBasico: BasicHistoryItem[];
}

export interface AdaptedSection {
  encabezado: string;
  contenido: string;
}

export interface AdaptedMaterial {
  id: string;
  institutionId: string;
  authorUid: string;
  authorName: string;
  titulo: string;
  archivoNombre: string;
  curso: string;
  asignatura: string;
  tipoAdaptacion: string;
  edadONivelLectura?: string;
  instruccionesPersonalizadas?: string;
  etiquetaCorta: string;
  textoOriginal: string;
  textoAdaptado?: string;
  seccionesAdaptadas: AdaptedSection[];
  notaDocente: string;
  estado: ResourceStatus;
  autor: string;
  ownerUid?: string;
  reviewComment?: string;
  reviewedBy?: string;
  seccionesPorCorregir?: SectionCorrectionFlag[];
  comentariosRevision?: ReviewComment[];
  reglasConsideradas?: AppliedRuleNotice[];
  requisitosRevision?: ReviewRequirementNotice[];
  createdAtLabel: string;
  actualizado: string;
  historialBasico: BasicHistoryItem[];
}

export interface InstitutionalRuleEntry extends BaseEntityMetadata {
  clave: string;
  nombre: string;
  descripcion: string;
  ambito?: RuleScope;
  requiereRevision?: boolean;
  activa: boolean;
  estado: AdminEntityStatus;
}

export interface TemplateEntry extends BaseEntityMetadata {
  codigo: string;
  titulo: string;
  etapa: string;
  tipoRecurso?: 'planificacion' | 'evaluacion' | 'general';
  formato?: string;
  camposObligatorios: string[];
  activa: boolean;
  estado: 'Aprobado' | 'Borrador' | 'Archivado';
}

export interface VersionHistoryEntry extends BaseEntityMetadata {
  entityType:
    | 'planificacion'
    | 'evaluacion'
    | 'rubrica'
    | 'material'
    | 'plantilla'
    | 'regla'
    | 'curso'
    | 'asignatura'
    | 'institucion'
    | 'usuario';
  entityId: string;
  entityTitle: string;
  targetOwnerUid: string;
  versionNumber: number;
  changeSummary: string;
  estado: ResourceStatus | AdminEntityStatus | UserStatus;
  snapshot: Record<string, unknown>;
}

export interface LibraryResource {
  id: string;
  institutionId: string;
  titulo: string;
  codigo?: string;
  tipo: ResourceType;
  curso: string;
  asignatura: string;
  autor: string;
  ownerUid?: string;
  estado: ResourceStatus;
  reviewComment?: string;
  reviewedBy?: string;
  seccionesPorCorregir?: SectionCorrectionFlag[];
  createdAtLabel?: string;
  actualizado: string;
  linkedId?: string;
  historialBasico?: BasicHistoryItem[];
}

export interface UpcomingClass {
  id: string;
  horario: string;
  esHoraActual?: boolean;
  cursoYAsignatura: string;
  tema: string;
  estadoEtiqueta: string;
  estadoTipo: 'success' | 'warning' | 'neutral';
  targetScreen: ScreenId;
  linkedId?: string;
}

export interface InstitutionalNotice {
  id: string;
  tipo: 'warning' | 'info' | 'success';
  titulo: string;
  descripcion: string;
}

export interface PendingReviewItem {
  id: string;
  resourceId: string;
  titulo: string;
  autor: string;
  ownerUid?: string;
  detalle: string;
  fecha: string;
  targetScreen: ScreenId;
  linkedId?: string;
  estado?: ResourceStatus;
  reviewComment?: string;
  seccionesPorCorregir?: SectionCorrectionFlag[];
}

export interface TeacherNotification {
  id: string;
  institutionId: string;
  recipientUid: string;
  recipientName: string;
  actorUid: string;
  actorName: string;
  resourceId: string;
  resourceType: 'Planificación' | 'Evaluación' | 'Material adaptado';
  resourceTitle: string;
  targetScreen: 'plan-editor' | 'evaluation-viewer' | 'material-adapter';
  decision: 'aprobado' | 'devuelto';
  newStatus: ResourceStatus;
  message: string;
  flaggedSectionsCount: number;
  leida: boolean;
  createdAtLabel: string;
  readAtLabel?: string;
}

export interface TeacherEntry {
  id: string;
  nombre: string;
  asignaturasYCursos: string;
  generados: number;
}

export interface AuditLogEntry {
  id: string;
  actorUid?: string;
  actor: string;
  accion: string;
  fecha: string;
}

export interface InstitutionalRulesConfig {
  competenciasLomloe: boolean;
  actividadesDua: boolean;
  rubricaSumativas: boolean;
  plantillaActiva: string;
  camposObligatoriosPlanificacion: string[];
  camposObligatoriosEvaluacion: string[];
  formatoPlanificacion: string;
  formatoEvaluacion: string;
}
