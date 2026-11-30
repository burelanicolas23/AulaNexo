import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  getDefaultScreenForRole,
  getHashForRoute,
  parseHashRoute,
} from '../auth/rbac';
import {
  ADMIN_PROFILE,
  COORDINATOR_PROFILE,
  DEFAULT_INSTITUTION_ID,
  INITIAL_ADAPTATIONS,
  INITIAL_AUDIT_LOG,
  INITIAL_COURSES,
  INITIAL_EVALUATIONS,
  INITIAL_INSTITUTIONAL_RULES,
  INITIAL_INSTITUTIONS,
  INITIAL_LIBRARY,
  INITIAL_MANAGED_USERS,
  INITIAL_NOTICES,
  INITIAL_PENDING_REVIEWS,
  INITIAL_PLANS,
  INITIAL_REVIEW_COMMENTS,
  INITIAL_RUBRICS,
  INITIAL_RULES_CONFIG,
  INITIAL_SUBJECTS,
  INITIAL_TEACHERS,
  INITIAL_TEMPLATES,
  INITIAL_TEACHER_NOTIFICATIONS,
  INITIAL_UPCOMING_CLASSES,
  INITIAL_VERSION_HISTORY,
  TEACHER_PROFILE,
} from '../data/initialData';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  appendBasicHistory,
  formatFirestoreTimestamp,
  markTeacherNotificationReadInFirestore,
  normalizeHistory,
  nowTimeLabel,
  persistCourse,
  persistEvaluation,
  persistInstitution,
  persistInstitutionalConfig,
  persistInstitutionalRule,
  persistLessonPlan,
  persistMaterial,
  persistReviewComment,
  persistRubric,
  persistSubject,
  persistTeacherNotification,
  persistTemplate,
  persistVersionHistory,
  sanitizeId,
  seedFirestoreDemoData,
} from '../services/firestorePersistence';
import {
  AdaptedMaterial,
  AppliedRuleNotice,
  AuditLogEntry,
  AuthSessionStatus,
  CourseEntry,
  Evaluation,
  InstitutionalNotice,
  InstitutionalRuleEntry,
  InstitutionalRulesConfig,
  InstitutionEntry,
  LessonPlan,
  LibraryResource,
  ManagedUserEntry,
  PendingReviewItem,
  ReferenceDocumentEntry,
  ResourceStatus,
  ReviewComment,
  ReviewRequirementNotice,
  RubricEntity,
  RuleScope,
  ScreenId,
  SectionCorrectionFlag,
  SubjectEntry,
  TeacherEntry,
  TeacherNotification,
  TemplateEntry,
  UpcomingClass,
  UserProfile,
  UserRole,
  VersionHistoryEntry,
} from '../types';
import {
  buildTeacherNotification,
  getNotificationTargetOpts,
  isPendingReviewStatus,
  sanitizeSectionFlags,
} from '../utils/reviewWorkflow';

const BOOTSTRAP_ADMIN_EMAIL = 'burelanicolas23@gmail.com';
const STORAGE_KEY = 'aulanexo_state_v3';

interface AulaNexoState {
  currentScreen: ScreenId;
  activeSectionAnchor: string | null;
  authStatus: AuthSessionStatus;
  isAuthenticated: boolean;
  isDemoSession: boolean;
  lastLogoutNotice: boolean;
  authError: string | null;
  user: UserProfile;
  rolePreview: UserRole | null;
  institutions: InstitutionEntry[];
  plans: LessonPlan[];
  activePlanId: string;
  evaluations: Evaluation[];
  activeEvaluationId: string;
  rubrics: RubricEntity[];
  adaptations: AdaptedMaterial[];
  activeAdaptationId: string;
  library: LibraryResource[];
  upcomingClasses: UpcomingClass[];
  notices: InstitutionalNotice[];
  pendingReviews: PendingReviewItem[];
  teachers: TeacherEntry[];
  managedUsers: ManagedUserEntry[];
  courses: CourseEntry[];
  subjects: SubjectEntry[];
  institutionalRules: InstitutionalRuleEntry[];
  templates: TemplateEntry[];
  referenceDocuments: ReferenceDocumentEntry[];
  reviewComments: ReviewComment[];
  notifications: TeacherNotification[];
  versionHistory: VersionHistoryEntry[];
  auditLog: AuditLogEntry[];
  rulesConfig: InstitutionalRulesConfig;
}

interface AulaNexoContextValue extends AulaNexoState {
  effectiveRole: UserRole;
  activeInstitution: InstitutionEntry;
  visibleNotifications: TeacherNotification[];
  unreadNotificationsCount: number;
  navigate: (
    screen: ScreenId,
    opts?: { anchor?: string; planId?: string; evalId?: string; adaptationId?: string }
  ) => void;
  loginWithGoogle: () => Promise<void>;
  enterDemoRole: (role: UserRole) => void;
  logout: () => Promise<void>;
  setRolePreview: (role: UserRole | null) => void;
  clearAuthError: () => void;
  activePlan: LessonPlan;
  activeEvaluation: Evaluation;
  activeAdaptation: AdaptedMaterial;
  savePlan: (updated: LessonPlan) => void;
  addGeneratedPlan: (plan: LessonPlan) => void;
  submitPlanForReview: (planId: string, overridePlan?: LessonPlan) => void;
  archivePlan: (planId: string) => void;
  saveEvaluation: (updated: Evaluation) => void;
  addGeneratedEvaluation: (evaluation: Evaluation) => void;
  submitEvaluationForReview: (evalId: string, overrideEval?: Evaluation) => void;
  archiveEvaluation: (evalId: string) => void;
  saveRubric: (rubric: RubricEntity) => void;
  saveAdaptation: (adaptation: AdaptedMaterial) => void;
  submitAdaptationForReview: (adaptationId: string, overrideAdaptation?: AdaptedMaterial) => void;
  archiveAdaptation: (adaptationId: string) => void;
  archiveLibraryItem: (libId: string) => void;
  openLibraryItem: (item: LibraryResource) => void;
  approveReview: (reviewId: string, comment?: string) => void;
  returnReview: (
    reviewId: string,
    comment: string,
    flaggedSections?: SectionCorrectionFlag[]
  ) => void;
  commentReview: (
    reviewId: string,
    comment: string,
    flaggedSections?: SectionCorrectionFlag[]
  ) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  openNotification: (notification: TeacherNotification) => void;
  updateInstitution: (patch: Partial<InstitutionEntry>) => void;
  updateRulesConfig: (patch: Partial<InstitutionalRulesConfig>) => void;
  toggleInstitutionalRule: (ruleId: string, activa: boolean) => void;
  createInstitutionalRule: (input: {
    nombre: string;
    descripcion: string;
    ambito: RuleScope;
    requiereRevision: boolean;
  }) => void;
  createOfficialTemplate: (
    code: string,
    title: string,
    etapa?: string,
    opts?: {
      tipoRecurso?: TemplateEntry['tipoRecurso'];
      formato?: string;
      camposObligatorios?: string[];
    }
  ) => void;
  toggleTemplateActive: (templateId: string, activa: boolean) => void;
  addTeacher: (nombre: string, asignaturasYCursos: string) => void;
  addCurricularDocument: (
    titulo: string,
    curso: string,
    opts?: { archivoNombre?: string; resumen?: string }
  ) => void;
  toggleCurricularDocumentActive: (docId: string, activo: boolean) => void;
  addManagedUser: (displayName: string, email: string, departmentOrRole: string, role: UserRole) => void;
  updateManagedUserRole: (uid: string, role: UserRole) => void;
  toggleManagedUserActive: (uid: string, active: boolean) => void;
  addCourse: (nombre: string, etapa: string, grupo: string) => void;
  toggleCourseActive: (courseId: string, active: boolean) => void;
  addSubject: (codigo: string, nombre: string, departamento: string, etapa: string) => void;
  toggleSubjectActive: (subjectId: string, active: boolean) => void;
}

const INITIAL_REFERENCE_DOCUMENTS: ReferenceDocumentEntry[] = INITIAL_LIBRARY.filter(
  (l) => l.tipo === 'Documento curricular'
).map((l) => {
  const isOrientaciones2026 = l.linkedId === 'doc-orientaciones-2026';
  return {
    id: l.linkedId || l.id,
    institutionId: l.institutionId,
    titulo: l.titulo,
    curso: l.curso,
    archivoNombre: isOrientaciones2026
      ? 'orientaciones_dua_2026_2027.pdf'
      : 'normativa_curricular_2025.pdf',
    resumen: isOrientaciones2026
      ? 'Guía interna para diseñar actividades multinivel, pautas de lectura clara y evaluación competencial.'
      : 'Histórico del curso anterior sobre criterios de evaluación y rúbricas.',
    autor: l.autor,
    ownerUid: l.ownerUid,
    estado: l.estado,
    activo: l.estado !== 'Archivado',
    createdAtLabel: l.createdAtLabel || '02 sep 2025',
    actualizado: l.actualizado,
    historialBasico: l.historialBasico,
  };
});

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getDemoProfileForRole(role: UserRole): UserProfile {
  if (role === 'coordinador') return COORDINATOR_PROFILE;
  if (role === 'administrador') return ADMIN_PROFILE;
  return TEACHER_PROFILE;
}

function loadCachedDomainData(): Omit<
  AulaNexoState,
  | 'currentScreen'
  | 'activeSectionAnchor'
  | 'authStatus'
  | 'isAuthenticated'
  | 'isDemoSession'
  | 'lastLogoutNotice'
  | 'authError'
  | 'user'
  | 'rolePreview'
> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AulaNexoState>;
      if (parsed && Array.isArray(parsed.plans) && Array.isArray(parsed.library)) {
        const parsedConfig = parsed.rulesConfig as Partial<InstitutionalRulesConfig> | undefined;
        return {
          institutions: parsed.institutions || INITIAL_INSTITUTIONS,
          plans: parsed.plans,
          activePlanId: parsed.activePlanId || parsed.plans[0]?.id || INITIAL_PLANS[0].id,
          evaluations: parsed.evaluations || INITIAL_EVALUATIONS,
          activeEvaluationId: parsed.activeEvaluationId || INITIAL_EVALUATIONS[0].id,
          rubrics: parsed.rubrics || INITIAL_RUBRICS,
          adaptations: parsed.adaptations || INITIAL_ADAPTATIONS,
          activeAdaptationId: parsed.activeAdaptationId || INITIAL_ADAPTATIONS[0].id,
          library: parsed.library,
          upcomingClasses: parsed.upcomingClasses || INITIAL_UPCOMING_CLASSES,
          notices: parsed.notices || INITIAL_NOTICES,
          pendingReviews: parsed.pendingReviews || INITIAL_PENDING_REVIEWS,
          teachers: parsed.teachers || INITIAL_TEACHERS,
          managedUsers: parsed.managedUsers || INITIAL_MANAGED_USERS,
          courses: parsed.courses || INITIAL_COURSES,
          subjects: parsed.subjects || INITIAL_SUBJECTS,
          institutionalRules: parsed.institutionalRules || INITIAL_INSTITUTIONAL_RULES,
          templates: parsed.templates || INITIAL_TEMPLATES,
          referenceDocuments: Array.isArray(parsed.referenceDocuments)
            ? parsed.referenceDocuments
            : INITIAL_REFERENCE_DOCUMENTS,
          reviewComments: parsed.reviewComments || INITIAL_REVIEW_COMMENTS,
          notifications: Array.isArray(parsed.notifications)
            ? parsed.notifications
            : INITIAL_TEACHER_NOTIFICATIONS,
          versionHistory: parsed.versionHistory || INITIAL_VERSION_HISTORY,
          auditLog: parsed.auditLog || INITIAL_AUDIT_LOG,
          rulesConfig: {
            competenciasLomloe:
              typeof parsedConfig?.competenciasLomloe === 'boolean'
                ? parsedConfig.competenciasLomloe
                : INITIAL_RULES_CONFIG.competenciasLomloe,
            actividadesDua:
              typeof parsedConfig?.actividadesDua === 'boolean'
                ? parsedConfig.actividadesDua
                : INITIAL_RULES_CONFIG.actividadesDua,
            rubricaSumativas:
              typeof parsedConfig?.rubricaSumativas === 'boolean'
                ? parsedConfig.rubricaSumativas
                : INITIAL_RULES_CONFIG.rubricaSumativas,
            plantillaActiva: parsedConfig?.plantillaActiva || INITIAL_RULES_CONFIG.plantillaActiva,
            camposObligatoriosPlanificacion: Array.isArray(
              parsedConfig?.camposObligatoriosPlanificacion
            )
              ? parsedConfig.camposObligatoriosPlanificacion
              : INITIAL_RULES_CONFIG.camposObligatoriosPlanificacion,
            camposObligatoriosEvaluacion: Array.isArray(
              parsedConfig?.camposObligatoriosEvaluacion
            )
              ? parsedConfig.camposObligatoriosEvaluacion
              : INITIAL_RULES_CONFIG.camposObligatoriosEvaluacion,
            formatoPlanificacion:
              typeof parsedConfig?.formatoPlanificacion === 'string'
                ? parsedConfig.formatoPlanificacion
                : INITIAL_RULES_CONFIG.formatoPlanificacion,
            formatoEvaluacion:
              typeof parsedConfig?.formatoEvaluacion === 'string'
                ? parsedConfig.formatoEvaluacion
                : INITIAL_RULES_CONFIG.formatoEvaluacion,
          },
        };
      }
    }
  } catch {
    // Fallback to initial defaults
  }

  return {
    institutions: INITIAL_INSTITUTIONS,
    plans: INITIAL_PLANS,
    activePlanId: INITIAL_PLANS[0].id,
    evaluations: INITIAL_EVALUATIONS,
    activeEvaluationId: INITIAL_EVALUATIONS[0].id,
    rubrics: INITIAL_RUBRICS,
    adaptations: INITIAL_ADAPTATIONS,
    activeAdaptationId: INITIAL_ADAPTATIONS[0].id,
    library: INITIAL_LIBRARY,
    upcomingClasses: INITIAL_UPCOMING_CLASSES,
    notices: INITIAL_NOTICES,
    pendingReviews: INITIAL_PENDING_REVIEWS,
    teachers: INITIAL_TEACHERS,
    managedUsers: INITIAL_MANAGED_USERS,
    courses: INITIAL_COURSES,
    subjects: INITIAL_SUBJECTS,
    institutionalRules: INITIAL_INSTITUTIONAL_RULES,
    templates: INITIAL_TEMPLATES,
    referenceDocuments: INITIAL_REFERENCE_DOCUMENTS,
    reviewComments: INITIAL_REVIEW_COMMENTS,
    notifications: INITIAL_TEACHER_NOTIFICATIONS,
    versionHistory: INITIAL_VERSION_HISTORY,
    auditLog: INITIAL_AUDIT_LOG,
    rulesConfig: INITIAL_RULES_CONFIG,
  };
}

function getInitialRoute(): { screen: ScreenId; anchor: string | null } {
  const parsed = parseHashRoute(window.location.hash);
  if (parsed) {
    return { screen: parsed.screen, anchor: parsed.anchor || null };
  }
  return { screen: 'login', anchor: null };
}

const AulaNexoContext = createContext<AulaNexoContextValue | null>(null);

export const AulaNexoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AulaNexoState>(() => {
    const cached = loadCachedDomainData();
    const initialRoute = getInitialRoute();
    return {
      currentScreen: initialRoute.screen,
      activeSectionAnchor: initialRoute.anchor,
      authStatus: 'loading',
      isAuthenticated: false,
      isDemoSession: false,
      lastLogoutNotice: false,
      authError: null,
      user: TEACHER_PROFILE,
      rolePreview: null,
      ...cached,
    };
  });

  // Persist non-auth domain cache locally only for active authenticated sessions (without user emails)
  useEffect(() => {
    if (!state.isAuthenticated) return;
    try {
      const toCache = {
        institutions: state.institutions,
        plans: state.plans,
        activePlanId: state.activePlanId,
        evaluations: state.evaluations,
        activeEvaluationId: state.activeEvaluationId,
        rubrics: state.rubrics,
        adaptations: state.adaptations,
        activeAdaptationId: state.activeAdaptationId,
        library: state.library,
        upcomingClasses: state.upcomingClasses,
        notices: state.notices,
        pendingReviews: state.pendingReviews,
        teachers: state.teachers,
        managedUsers: state.managedUsers.map(({ email: _omit, ...rest }) => rest),
        courses: state.courses,
        subjects: state.subjects,
        institutionalRules: state.institutionalRules,
        templates: state.templates,
        referenceDocuments: state.referenceDocuments,
        reviewComments: state.reviewComments,
        notifications: state.notifications,
        versionHistory: state.versionHistory,
        auditLog: state.auditLog,
        rulesConfig: state.rulesConfig,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toCache));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    state.isAuthenticated,
    state.institutions,
    state.plans,
    state.activePlanId,
    state.evaluations,
    state.activeEvaluationId,
    state.rubrics,
    state.adaptations,
    state.activeAdaptationId,
    state.library,
    state.upcomingClasses,
    state.notices,
    state.pendingReviews,
    state.teachers,
    state.managedUsers,
    state.courses,
    state.subjects,
    state.institutionalRules,
    state.templates,
    state.referenceDocuments,
    state.reviewComments,
    state.notifications,
    state.versionHistory,
    state.auditLog,
    state.rulesConfig,
  ]);

  // Hash route listener
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute(window.location.hash);
      if (parsed) {
        setState((prev) => ({
          ...prev,
          currentScreen: parsed.screen,
          activeSectionAnchor: parsed.anchor || null,
        }));
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Anchor scroll
  useEffect(() => {
    if (state.activeSectionAnchor) {
      const id = state.activeSectionAnchor;
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [state.currentScreen, state.activeSectionAnchor]);

  // Helper: record version history in state + Firestore
  const recordVersionSnapshot = (params: {
    entityType: VersionHistoryEntry['entityType'];
    entityId: string;
    entityTitle: string;
    targetOwnerUid?: string;
    changeSummary: string;
    estado: VersionHistoryEntry['estado'];
    snapshot: Record<string, unknown>;
  }) => {
    const existingCount = state.versionHistory.filter(
      (v) => v.entityType === params.entityType && v.entityId === params.entityId
    ).length;
    const versionNumber = existingCount + 1;
    const entry: VersionHistoryEntry = {
      id: sanitizeId(`ver-${params.entityId}-${Date.now()}`),
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      entityType: params.entityType,
      entityId: params.entityId,
      entityTitle: params.entityTitle,
      targetOwnerUid: params.targetOwnerUid || state.user.uid,
      versionNumber,
      changeSummary: params.changeSummary,
      estado: params.estado,
      snapshot: params.snapshot,
      createdAtLabel: nowTimeLabel(),
      updatedAtLabel: nowTimeLabel(),
      historialBasico: [
        { fecha: nowTimeLabel(), autor: state.user.name, accion: `v${versionNumber}: ${params.changeSummary}` },
      ],
    };

    setState((prev) => ({
      ...prev,
      versionHistory: [entry, ...prev.versionHistory].slice(0, 80),
    }));

    void persistVersionHistory(entry);
  };

  // Helper: append audit log
  const pushAuditLog = (actorUid: string, actor: string, accion: string) => {
    const id = sanitizeId(`aud-${Date.now()}`);
    const fecha = nowTimeLabel();
    const entry: AuditLogEntry = { id, actorUid, actor, accion, fecha };
    setState((prev) => ({
      ...prev,
      auditLog: [entry, ...prev.auditLog],
    }));

    if (auth.currentUser) {
      void setDoc(doc(db, 'auditLogs', id), {
        actorUid: auth.currentUser.uid,
        actor: actor.slice(0, 100),
        accion: accion.slice(0, 300),
        fecha,
        visibility: 'staff',
        createdAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`));
    }
  };

  // Firebase Auth listener + real-time listeners for all 12 MVP entities
  useEffect(() => {
    let unsubs: Array<() => void> = [];

    const clearSubs = () => {
      unsubs.forEach((u) => u());
      unsubs = [];
    };

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      clearSubs();

      if (!fbUser) {
        setState((prev) => {
          if (prev.isDemoSession) return prev;
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            // Ignore storage access errors
          }
          return {
            ...prev,
            authStatus: 'signed_out',
            isAuthenticated: false,
            isDemoSession: false,
            rolePreview: null,
            user: TEACHER_PROFILE,
            institutions: INITIAL_INSTITUTIONS,
            plans: INITIAL_PLANS,
            activePlanId: INITIAL_PLANS[0].id,
            evaluations: INITIAL_EVALUATIONS,
            activeEvaluationId: INITIAL_EVALUATIONS[0].id,
            rubrics: INITIAL_RUBRICS,
            adaptations: INITIAL_ADAPTATIONS,
            activeAdaptationId: INITIAL_ADAPTATIONS[0].id,
            library: INITIAL_LIBRARY,
            upcomingClasses: INITIAL_UPCOMING_CLASSES,
            notices: INITIAL_NOTICES,
            pendingReviews: INITIAL_PENDING_REVIEWS,
            teachers: INITIAL_TEACHERS,
            managedUsers: INITIAL_MANAGED_USERS,
            courses: INITIAL_COURSES,
            subjects: INITIAL_SUBJECTS,
            institutionalRules: INITIAL_INSTITUTIONAL_RULES,
            templates: INITIAL_TEMPLATES,
            referenceDocuments: INITIAL_REFERENCE_DOCUMENTS,
            reviewComments: INITIAL_REVIEW_COMMENTS,
            notifications: INITIAL_TEACHER_NOTIFICATIONS,
            versionHistory: INITIAL_VERSION_HISTORY,
            auditLog: INITIAL_AUDIT_LOG,
            rulesConfig: INITIAL_RULES_CONFIG,
          };
        });
        return;
      }

      try {
        const roleRef = doc(db, 'userRoles', fbUser.uid);
        let roleSnap = await getDoc(roleRef).catch((err) =>
          handleFirestoreError(err, OperationType.GET, `userRoles/${fbUser.uid}`)
        );

        const isBootstrap =
          fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && fbUser.emailVerified;

        if (!roleSnap.exists()) {
          const displayName =
            fbUser.displayName?.trim() || fbUser.email?.split('@')[0] || 'Docente AulaNexo';
          const initialRole: UserRole = isBootstrap ? 'administrador' : 'docente';
          const dept = isBootstrap ? 'Administración del Centro' : 'Departamento Docente';

          await setDoc(roleRef, {
            id: fbUser.uid,
            uid: fbUser.uid,
            institutionId: DEFAULT_INSTITUTION_ID,
            authorUid: fbUser.uid,
            authorName: displayName.slice(0, 100),
            displayName: displayName.slice(0, 100),
            initials: getInitials(displayName),
            departmentOrRole: dept,
            role: initialRole,
            active: true,
            estado: 'Activo',
            historialBasico: [
              {
                fecha: nowTimeLabel(),
                autor: displayName.slice(0, 100),
                accion: `Alta automática con rol ${initialRole}`,
              },
            ],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `userRoles/${fbUser.uid}`));

          await setDoc(doc(db, 'users', fbUser.uid, 'private', 'info'), {
            uid: fbUser.uid,
            email: (fbUser.email || '').slice(0, 160),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) =>
            handleFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}/private/info`)
          );

          roleSnap = await getDoc(roleRef).catch((err) =>
            handleFirestoreError(err, OperationType.GET, `userRoles/${fbUser.uid}`)
          );
        }

        const roleData = roleSnap.data() as {
          uid: string;
          institutionId?: string;
          displayName: string;
          initials: string;
          departmentOrRole: string;
          role: UserRole;
          active: boolean;
        };

        const resolvedRole: UserRole = isBootstrap ? 'administrador' : roleData.role || 'docente';
        const profile: UserProfile = {
          uid: fbUser.uid,
          institutionId: roleData.institutionId || DEFAULT_INSTITUTION_ID,
          name: roleData.displayName || fbUser.displayName || 'Docente AulaNexo',
          initials: roleData.initials || getInitials(roleData.displayName || 'AN'),
          departmentOrRole: roleData.departmentOrRole || 'Colegio San Marcos',
          email: fbUser.email || '',
          role: resolvedRole,
          active: roleData.active !== false,
          emailVerified: fbUser.emailVerified,
        };

        // Seed test data across all 12 Firestore entities on admin session if empty
        if (resolvedRole === 'administrador') {
          await seedFirestoreDemoData(fbUser.uid, profile.name);
        }

        // 1. Self role profile listener
        unsubs.push(
          onSnapshot(
            roleRef,
            (snap) => {
              if (snap.exists()) {
                const d = snap.data() as {
                  displayName: string;
                  initials: string;
                  departmentOrRole: string;
                  role: UserRole;
                  active: boolean;
                };
                setState((prev) => ({
                  ...prev,
                  user: {
                    ...prev.user,
                    name: d.displayName,
                    initials: d.initials,
                    departmentOrRole: d.departmentOrRole,
                    role: isBootstrap ? 'administrador' : d.role,
                    active: d.active,
                  },
                }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.GET, `userRoles/${fbUser.uid}`)
          )
        );

        // 2. Institutions listener
        unsubs.push(
          onSnapshot(
            query(collection(db, 'institutions'), where('estado', 'in', ['Activo', 'Inactivo'])),
            (snap) => {
              if (!snap.empty) {
                const list: InstitutionEntry[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || d.id),
                    nombre: String(data.nombre || 'Colegio San Marcos'),
                    codigo: String(data.codigo || 'CSM-2026'),
                    ciudad: String(data.ciudad || 'Madrid'),
                    etapas: String(data.etapas || 'ESO y Bachillerato'),
                    anioAcademico: String(data.anioAcademico || '2026-2027'),
                    authorUid: String(data.authorUid || ''),
                    authorName: String(data.authorName || 'Administración'),
                    estado: (data.estado as InstitutionEntry['estado']) || 'Activo',
                    createdAtLabel: formatFirestoreTimestamp(data.createdAt, '01 sep 2026'),
                    updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                    historialBasico: normalizeHistory(
                      data.historialBasico as InstitutionEntry['historialBasico'],
                      String(data.authorName || 'Administración')
                    ),
                  };
                });
                setState((prev) => ({ ...prev, institutions: list }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'institutions')
          )
        );

        // 3. Courses listener
        unsubs.push(
          onSnapshot(
            query(collection(db, 'courses'), where('active', 'in', [true, false])),
            (snap) => {
              if (!snap.empty) {
                const list: CourseEntry[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                    authorUid: String(data.authorUid || ''),
                    authorName: String(data.authorName || 'Administración'),
                    nombre: String(data.nombre || ''),
                    etapa: String(data.etapa || ''),
                    grupo: String(data.grupo || ''),
                    active: Boolean(data.active),
                    estado: (data.estado as CourseEntry['estado']) || (data.active ? 'Activo' : 'Inactivo'),
                    createdAtLabel: formatFirestoreTimestamp(data.createdAt, '01 sep 2026'),
                    updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                    historialBasico: normalizeHistory(
                      data.historialBasico as CourseEntry['historialBasico'],
                      String(data.authorName || 'Administración')
                    ),
                  };
                });
                setState((prev) => ({ ...prev, courses: list }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'courses')
          )
        );

        // 4. Subjects listener
        unsubs.push(
          onSnapshot(
            query(collection(db, 'subjects'), where('active', 'in', [true, false])),
            (snap) => {
              if (!snap.empty) {
                const list: SubjectEntry[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                    authorUid: String(data.authorUid || ''),
                    authorName: String(data.authorName || 'Administración'),
                    codigo: String(data.codigo || ''),
                    nombre: String(data.nombre || ''),
                    departamento: String(data.departamento || ''),
                    etapa: String(data.etapa || ''),
                    active: Boolean(data.active),
                    estado: (data.estado as SubjectEntry['estado']) || (data.active ? 'Activo' : 'Inactivo'),
                    createdAtLabel: formatFirestoreTimestamp(data.createdAt, '01 sep 2026'),
                    updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                    historialBasico: normalizeHistory(
                      data.historialBasico as SubjectEntry['historialBasico'],
                      String(data.authorName || 'Administración')
                    ),
                  };
                });
                setState((prev) => ({ ...prev, subjects: list }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'subjects')
          )
        );

        // 5. Institutional rules + config listeners
        unsubs.push(
          onSnapshot(
            doc(db, 'institutionalConfig', 'default'),
            (snap) => {
              if (snap.exists()) {
                const d = snap.data() as Partial<InstitutionalRulesConfig>;
                setState((prev) => ({
                  ...prev,
                  rulesConfig: {
                    competenciasLomloe: Boolean(d.competenciasLomloe),
                    actividadesDua: Boolean(d.actividadesDua),
                    rubricaSumativas: Boolean(d.rubricaSumativas),
                    plantillaActiva: d.plantillaActiva || 'PL-ESO-2026',
                    camposObligatoriosPlanificacion: Array.isArray(
                      d.camposObligatoriosPlanificacion
                    )
                      ? d.camposObligatoriosPlanificacion
                      : prev.rulesConfig.camposObligatoriosPlanificacion,
                    camposObligatoriosEvaluacion: Array.isArray(d.camposObligatoriosEvaluacion)
                      ? d.camposObligatoriosEvaluacion
                      : prev.rulesConfig.camposObligatoriosEvaluacion,
                    formatoPlanificacion:
                      typeof d.formatoPlanificacion === 'string'
                        ? d.formatoPlanificacion
                        : prev.rulesConfig.formatoPlanificacion,
                    formatoEvaluacion:
                      typeof d.formatoEvaluacion === 'string'
                        ? d.formatoEvaluacion
                        : prev.rulesConfig.formatoEvaluacion,
                  },
                }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.GET, 'institutionalConfig/default')
          )
        );

        unsubs.push(
          onSnapshot(
            query(collection(db, 'institutionalRules'), where('estado', 'in', ['Activo', 'Inactivo'])),
            (snap) => {
              if (!snap.empty) {
                const list: InstitutionalRuleEntry[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                    authorUid: String(data.authorUid || ''),
                    authorName: String(data.authorName || 'Administración'),
                    clave: String(data.clave || d.id),
                    nombre: String(data.nombre || ''),
                    descripcion: String(data.descripcion || ''),
                    ambito: (data.ambito as RuleScope) || 'general',
                    requiereRevision: Boolean(data.requiereRevision),
                    activa: Boolean(data.activa),
                    estado: (data.estado as InstitutionalRuleEntry['estado']) || 'Activo',
                    createdAtLabel: formatFirestoreTimestamp(data.createdAt, '01 sep 2026'),
                    updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                    historialBasico: normalizeHistory(
                      data.historialBasico as InstitutionalRuleEntry['historialBasico'],
                      String(data.authorName || 'Administración')
                    ),
                  };
                });
                setState((prev) => ({ ...prev, institutionalRules: list }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'institutionalRules')
          )
        );

        // 6. Templates listener (also syncs into LibraryResource)
        unsubs.push(
          onSnapshot(
            query(collection(db, 'templates'), where('estado', 'in', ['Aprobado', 'Borrador', 'Archivado'])),
            (snap) => {
              if (!snap.empty) {
                const tplList: TemplateEntry[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                    authorUid: String(data.authorUid || ''),
                    authorName: String(data.authorName || 'Jefatura de Estudios'),
                    codigo: String(data.codigo || 'PL-2026'),
                    titulo: String(data.titulo || 'Plantilla'),
                    etapa: String(data.etapa || 'Toda la ESO'),
                    tipoRecurso:
                      (data.tipoRecurso as TemplateEntry['tipoRecurso']) || 'general',
                    formato: typeof data.formato === 'string' ? data.formato : '',
                    camposObligatorios: Array.isArray(data.camposObligatorios)
                      ? (data.camposObligatorios as string[])
                      : ['Objetivos', 'Criterios'],
                    activa: Boolean(data.activa),
                    estado: (data.estado as TemplateEntry['estado']) || 'Aprobado',
                    createdAtLabel: formatFirestoreTimestamp(data.createdAt, '15 oct 2026'),
                    updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                    historialBasico: normalizeHistory(
                      data.historialBasico as TemplateEntry['historialBasico'],
                      String(data.authorName || 'Jefatura de Estudios')
                    ),
                  };
                });
                setState((prev) => {
                  const nextLib = [...prev.library];
                  tplList.forEach((tpl) => {
                    const libItem: LibraryResource = {
                      id: `lib-${tpl.id}`,
                      institutionId: tpl.institutionId,
                      titulo: tpl.titulo,
                      codigo: tpl.codigo,
                      tipo: 'Plantilla',
                      curso: tpl.etapa,
                      asignatura: 'Todas',
                      autor: tpl.authorName,
                      ownerUid: tpl.authorUid,
                      estado: tpl.estado,
                      createdAtLabel: tpl.createdAtLabel,
                      actualizado: tpl.updatedAtLabel,
                      linkedId: tpl.id,
                      historialBasico: tpl.historialBasico,
                    };
                    const idx = nextLib.findIndex((l) => l.linkedId === tpl.id || l.codigo === tpl.codigo);
                    if (idx >= 0) nextLib[idx] = libItem;
                    else nextLib.unshift(libItem);
                  });
                  return { ...prev, templates: tplList, library: nextLib };
                });
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'templates')
          )
        );

        // 7. Staff directory listener (admin/coordinator)
        if (resolvedRole === 'administrador' || resolvedRole === 'coordinador') {
          const usersQuery = isBootstrap
            ? query(collection(db, 'userRoles'), where('active', 'in', [true, false]))
            : query(collection(db, 'userRoles'), where('active', '==', true));

          unsubs.push(
            onSnapshot(
              usersQuery,
              (snap) => {
                if (!snap.empty) {
                  const remoteUsers: ManagedUserEntry[] = snap.docs.map((d) => {
                    const data = d.data() as Record<string, unknown>;
                    return {
                      id: String(data.id || d.id),
                      uid: String(data.uid || d.id),
                      institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                      authorUid: String(data.authorUid || d.id),
                      authorName: String(data.authorName || 'Administración'),
                      displayName: String(data.displayName || 'Usuario'),
                      initials: String(data.initials || 'AN'),
                      departmentOrRole: String(data.departmentOrRole || ''),
                      role: (data.role as UserRole) || 'docente',
                      active: Boolean(data.active),
                      estado: (data.estado as ManagedUserEntry['estado']) || (data.active ? 'Activo' : 'Suspendido'),
                      createdAtLabel: formatFirestoreTimestamp(data.createdAt, 'Hoy'),
                      updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                      historialBasico: normalizeHistory(
                        data.historialBasico as ManagedUserEntry['historialBasico'],
                        String(data.authorName || 'Administración')
                      ),
                    };
                  });
                  setState((prev) => {
                    const remoteIds = new Set(remoteUsers.map((u) => u.uid));
                    const merged = [
                      ...remoteUsers,
                      ...INITIAL_MANAGED_USERS.filter((u) => !remoteIds.has(u.uid)),
                    ];
                    return { ...prev, managedUsers: merged };
                  });
                }
              },
              (err) => handleFirestoreError(err, OperationType.LIST, 'userRoles')
            )
          );
        }

        // 8. Lesson Plans listeners
        const syncRemotePlans = (docs: Array<Record<string, unknown>>) => {
          if (docs.length === 0) return;
          setState((prev) => {
            const nextPlans = [...prev.plans];
            const nextLib = [...prev.library];
            const nextPending = [...prev.pendingReviews];

            docs.forEach((raw) => {
              const id = String(raw.id);
              const details = (raw.details as Record<string, unknown>) || {};
              const planObj: LessonPlan = {
                id,
                institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                authorUid: String(raw.authorUid || raw.ownerUid || ''),
                authorName: String(raw.authorName || 'Docente'),
                ownerUid: String(raw.ownerUid || raw.authorUid || ''),
                autor: String(raw.authorName || 'Docente'),
                titulo: String(raw.titulo || 'Planificación'),
                curso: String(raw.curso || '2.º ESO'),
                asignatura: String(raw.asignatura || 'General'),
                nivel: String(raw.nivel || 'ESO'),
                plantilla: String(raw.plantilla || 'PL-ESO-2026'),
                tiempoEstimado: String(raw.tiempoEstimado || '55 minutos'),
                cumplimiento: Number(raw.cumplimiento ?? 100),
                objetivos: String(details.objetivos || ''),
                competencias: String(details.competencias || ''),
                materiales: String(details.materiales || ''),
                introduccion: String(details.introduccion || ''),
                actividadesPrincipales: String(details.actividadesPrincipales || ''),
                actividadesDiferenciadas: String(details.actividadesDiferenciadas || ''),
                evaluacion: details.evaluacion ? String(details.evaluacion) : undefined,
                criteriosEvaluacion: String(details.criteriosLogro || details.criteriosEvaluacion || ''),
                criteriosLogro: details.criteriosLogro ? String(details.criteriosLogro) : undefined,
                tareas: String(details.tareas || ''),
                estado: (raw.estado as ResourceStatus) || 'Borrador',
                reviewComment: raw.reviewComment ? String(raw.reviewComment) : undefined,
                reviewedBy: raw.reviewedBy ? String(raw.reviewedBy) : undefined,
                seccionesPorCorregir: Array.isArray(raw.seccionesPorCorregir)
                  ? sanitizeSectionFlags(raw.seccionesPorCorregir as SectionCorrectionFlag[])
                  : [],
                reglasConsideradas: Array.isArray(details.reglasConsideradas)
                  ? (details.reglasConsideradas as AppliedRuleNotice[])
                  : undefined,
                requisitosRevision: Array.isArray(details.requisitosRevision)
                  ? (details.requisitosRevision as ReviewRequirementNotice[])
                  : undefined,
                createdAtLabel: formatFirestoreTimestamp(raw.createdAt, 'Hoy'),
                actualizado: String(raw.actualizadoLabel || formatFirestoreTimestamp(raw.updatedAt, 'Hoy')),
                historialBasico: normalizeHistory(
                  raw.historialBasico as LessonPlan['historialBasico'],
                  String(raw.authorName || 'Docente')
                ),
              };

              const pIdx = nextPlans.findIndex((p) => p.id === id);
              if (pIdx >= 0) nextPlans[pIdx] = planObj;
              else nextPlans.unshift(planObj);

              const libItem: LibraryResource = {
                id: `lib-${id}`,
                institutionId: planObj.institutionId,
                titulo: planObj.titulo,
                tipo: 'Planificación',
                curso: planObj.curso,
                asignatura: planObj.asignatura,
                autor: planObj.autor,
                ownerUid: planObj.ownerUid,
                estado: planObj.estado,
                reviewComment: planObj.reviewComment,
                reviewedBy: planObj.reviewedBy,
                seccionesPorCorregir: planObj.seccionesPorCorregir,
                createdAtLabel: planObj.createdAtLabel,
                actualizado: planObj.actualizado,
                linkedId: id,
                historialBasico: planObj.historialBasico,
              };
              const libIdx = nextLib.findIndex((l) => l.linkedId === id);
              if (libIdx >= 0) nextLib[libIdx] = libItem;
              else nextLib.unshift(libItem);

              const revIdx = nextPending.findIndex((r) => r.linkedId === id);
              if (isPendingReviewStatus(planObj.estado)) {
                const revItem: PendingReviewItem = {
                  id: `rev-${id}`,
                  resourceId: `lib-${id}`,
                  titulo: `Planificación: ${planObj.titulo}`,
                  autor: planObj.autor,
                  ownerUid: planObj.ownerUid,
                  detalle: `${planObj.autor} · ${planObj.asignatura} ${planObj.curso} · ${planObj.actualizado}`,
                  fecha: planObj.actualizado,
                  targetScreen: 'plan-editor',
                  linkedId: id,
                  estado: planObj.estado,
                  reviewComment: planObj.reviewComment,
                  seccionesPorCorregir: planObj.seccionesPorCorregir,
                };
                if (revIdx >= 0) nextPending[revIdx] = revItem;
                else nextPending.unshift(revItem);
              } else if (revIdx >= 0) {
                nextPending.splice(revIdx, 1);
              }
            });

            return { ...prev, plans: nextPlans, library: nextLib, pendingReviews: nextPending };
          });
        };

        const planQ1 = isBootstrap
          ? collection(db, 'lessonPlans')
          : query(collection(db, 'lessonPlans'), where('ownerUid', '==', fbUser.uid));
        unsubs.push(
          onSnapshot(
            planQ1,
            (snap) => syncRemotePlans(snap.docs.map((d) => d.data() as Record<string, unknown>)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'lessonPlans')
          )
        );
        if (!isBootstrap) {
          const planQ2 =
            resolvedRole === 'coordinador' || resolvedRole === 'administrador'
              ? query(
                  collection(db, 'lessonPlans'),
                  where('estado', 'in', ['Aprobado', 'En revisión', 'Pendiente de revisión', 'Devuelto para cambios'])
                )
              : query(collection(db, 'lessonPlans'), where('estado', '==', 'Aprobado'));
          unsubs.push(
            onSnapshot(
              planQ2,
              (snap) => syncRemotePlans(snap.docs.map((d) => d.data() as Record<string, unknown>)),
              (err) => handleFirestoreError(err, OperationType.LIST, 'lessonPlans')
            )
          );
        }

        // 9. Evaluations listeners
        const syncRemoteEvaluations = (docs: Array<Record<string, unknown>>) => {
          if (docs.length === 0) return;
          setState((prev) => {
            const nextEvals = [...prev.evaluations];
            const nextLib = [...prev.library];
            const nextPending = [...prev.pendingReviews];

            docs.forEach((raw) => {
              const id = String(raw.id);
              const details = (raw.details as Record<string, unknown>) || {};
              const evalObj: Evaluation = {
                id,
                institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                authorUid: String(raw.authorUid || raw.ownerUid || ''),
                authorName: String(raw.authorName || 'Docente'),
                ownerUid: String(raw.ownerUid || raw.authorUid || ''),
                autor: String(raw.authorName || 'Docente'),
                titulo: String(raw.titulo || 'Evaluación'),
                tipo: String(raw.tipo || 'Formativa'),
                asignatura: String(raw.asignatura || 'General'),
                curso: String(raw.curso || '2.º ESO'),
                tema: String(raw.tema || raw.titulo || ''),
                dificultad: String(raw.dificultad || 'Dificultad media'),
                tiempoEstimado: String(raw.tiempoEstimado || '30 min'),
                nivelesCognitivos: String(raw.nivelesCognitivos || 'Comprensión y Análisis'),
                objetivoAprendizaje: details.objetivoAprendizaje ? String(details.objetivoAprendizaje) : undefined,
                instruccionesEstudiantes: details.instruccionesEstudiantes
                  ? String(details.instruccionesEstudiantes)
                  : undefined,
                criteriosCorreccion: details.criteriosCorreccion
                  ? String(details.criteriosCorreccion)
                  : undefined,
                rubricId: raw.rubricId ? String(raw.rubricId) : undefined,
                preguntas: Array.isArray(details.preguntas)
                  ? (details.preguntas as Evaluation['preguntas'])
                  : [],
                rubrica: Array.isArray(details.rubrica)
                  ? (details.rubrica as Evaluation['rubrica'])
                  : [],
                estado: (raw.estado as ResourceStatus) || 'Pendiente de revisión',
                reviewComment: raw.reviewComment ? String(raw.reviewComment) : undefined,
                reviewedBy: raw.reviewedBy ? String(raw.reviewedBy) : undefined,
                seccionesPorCorregir: Array.isArray(raw.seccionesPorCorregir)
                  ? sanitizeSectionFlags(raw.seccionesPorCorregir as SectionCorrectionFlag[])
                  : [],
                reglasConsideradas: Array.isArray(details.reglasConsideradas)
                  ? (details.reglasConsideradas as AppliedRuleNotice[])
                  : undefined,
                requisitosRevision: Array.isArray(details.requisitosRevision)
                  ? (details.requisitosRevision as ReviewRequirementNotice[])
                  : undefined,
                createdAtLabel: formatFirestoreTimestamp(raw.createdAt, 'Hoy'),
                actualizado: String(raw.actualizadoLabel || formatFirestoreTimestamp(raw.updatedAt, 'Hoy')),
                historialBasico: normalizeHistory(
                  raw.historialBasico as Evaluation['historialBasico'],
                  String(raw.authorName || 'Docente')
                ),
              };

              const eIdx = nextEvals.findIndex((e) => e.id === id);
              if (eIdx >= 0) nextEvals[eIdx] = evalObj;
              else nextEvals.unshift(evalObj);

              const libItem: LibraryResource = {
                id: `lib-${id}`,
                institutionId: evalObj.institutionId,
                titulo: evalObj.titulo,
                tipo: 'Evaluación',
                curso: evalObj.curso,
                asignatura: evalObj.asignatura,
                autor: evalObj.autor,
                ownerUid: evalObj.ownerUid,
                estado: evalObj.estado,
                reviewComment: evalObj.reviewComment,
                reviewedBy: evalObj.reviewedBy,
                seccionesPorCorregir: evalObj.seccionesPorCorregir,
                createdAtLabel: evalObj.createdAtLabel,
                actualizado: evalObj.actualizado,
                linkedId: id,
                historialBasico: evalObj.historialBasico,
              };
              const libIdx = nextLib.findIndex((l) => l.linkedId === id);
              if (libIdx >= 0) nextLib[libIdx] = libItem;
              else nextLib.unshift(libItem);

              const revIdx = nextPending.findIndex((r) => r.linkedId === id);
              if (isPendingReviewStatus(evalObj.estado)) {
                const revItem: PendingReviewItem = {
                  id: `rev-${id}`,
                  resourceId: `lib-${id}`,
                  titulo: `Evaluación: ${evalObj.titulo}`,
                  autor: evalObj.autor,
                  ownerUid: evalObj.ownerUid,
                  detalle: `${evalObj.autor} · ${evalObj.asignatura} ${evalObj.curso} · ${evalObj.actualizado}`,
                  fecha: evalObj.actualizado,
                  targetScreen: 'evaluation-viewer',
                  linkedId: id,
                  estado: evalObj.estado,
                  reviewComment: evalObj.reviewComment,
                  seccionesPorCorregir: evalObj.seccionesPorCorregir,
                };
                if (revIdx >= 0) nextPending[revIdx] = revItem;
                else nextPending.unshift(revItem);
              } else if (revIdx >= 0) {
                nextPending.splice(revIdx, 1);
              }
            });

            return { ...prev, evaluations: nextEvals, library: nextLib, pendingReviews: nextPending };
          });
        };

        const evalQ1 = isBootstrap
          ? collection(db, 'evaluations')
          : query(collection(db, 'evaluations'), where('ownerUid', '==', fbUser.uid));
        unsubs.push(
          onSnapshot(
            evalQ1,
            (snap) => syncRemoteEvaluations(snap.docs.map((d) => d.data() as Record<string, unknown>)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'evaluations')
          )
        );
        if (!isBootstrap) {
          const evalQ2 =
            resolvedRole === 'coordinador' || resolvedRole === 'administrador'
              ? query(
                  collection(db, 'evaluations'),
                  where('estado', 'in', ['Aprobado', 'En revisión', 'Pendiente de revisión', 'Devuelto para cambios'])
                )
              : query(collection(db, 'evaluations'), where('estado', '==', 'Aprobado'));
          unsubs.push(
            onSnapshot(
              evalQ2,
              (snap) => syncRemoteEvaluations(snap.docs.map((d) => d.data() as Record<string, unknown>)),
              (err) => handleFirestoreError(err, OperationType.LIST, 'evaluations')
            )
          );
        }

        // 10. Rubrics listeners
        const syncRemoteRubrics = (docs: Array<Record<string, unknown>>) => {
          if (docs.length === 0) return;
          setState((prev) => {
            const nextRubrics = [...prev.rubrics];
            docs.forEach((raw) => {
              const id = String(raw.id);
              const rub: RubricEntity = {
                id,
                institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                authorUid: String(raw.authorUid || raw.ownerUid || ''),
                authorName: String(raw.authorName || 'Docente'),
                ownerUid: String(raw.ownerUid || raw.authorUid || ''),
                titulo: String(raw.titulo || 'Rúbrica'),
                evaluationId: raw.evaluationId ? String(raw.evaluationId) : undefined,
                asignatura: String(raw.asignatura || 'General'),
                curso: String(raw.curso || '2.º ESO'),
                criterios: Array.isArray(raw.criterios) ? (raw.criterios as RubricEntity['criterios']) : [],
                estado: (raw.estado as ResourceStatus) || 'Borrador',
                createdAtLabel: formatFirestoreTimestamp(raw.createdAt, 'Hoy'),
                updatedAtLabel: formatFirestoreTimestamp(raw.updatedAt, 'Hoy'),
                historialBasico: normalizeHistory(
                  raw.historialBasico as RubricEntity['historialBasico'],
                  String(raw.authorName || 'Docente')
                ),
              };
              const idx = nextRubrics.findIndex((r) => r.id === id);
              if (idx >= 0) nextRubrics[idx] = rub;
              else nextRubrics.unshift(rub);
            });
            return { ...prev, rubrics: nextRubrics };
          });
        };

        const rubQ1 = isBootstrap
          ? collection(db, 'rubrics')
          : query(collection(db, 'rubrics'), where('ownerUid', '==', fbUser.uid));
        unsubs.push(
          onSnapshot(
            rubQ1,
            (snap) => syncRemoteRubrics(snap.docs.map((d) => d.data() as Record<string, unknown>)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'rubrics')
          )
        );
        if (!isBootstrap) {
          const rubQ2 =
            resolvedRole === 'coordinador' || resolvedRole === 'administrador'
              ? query(
                  collection(db, 'rubrics'),
                  where('estado', 'in', ['Aprobado', 'En revisión', 'Pendiente de revisión', 'Devuelto para cambios'])
                )
              : query(collection(db, 'rubrics'), where('estado', '==', 'Aprobado'));
          unsubs.push(
            onSnapshot(
              rubQ2,
              (snap) => syncRemoteRubrics(snap.docs.map((d) => d.data() as Record<string, unknown>)),
              (err) => handleFirestoreError(err, OperationType.LIST, 'rubrics')
            )
          );
        }

        // 11. Materials listeners (adapted materials & curricular documents)
        const syncRemoteMaterials = (docs: Array<Record<string, unknown>>) => {
          if (docs.length === 0) return;
          setState((prev) => {
            const nextAdaptations = [...prev.adaptations];
            const nextLib = [...prev.library];
            const nextPending = [...prev.pendingReviews];
            const nextRefDocs = [...prev.referenceDocuments];

            docs.forEach((raw) => {
              const id = String(raw.id);
              const tipo = raw.tipo as LibraryResource['tipo'];
              const details = (raw.details as Record<string, unknown>) || {};
              const autor = String(raw.authorName || 'Docente');
              const ownerUid = String(raw.ownerUid || raw.authorUid || '');
              const estado = (raw.estado as ResourceStatus) || 'Borrador';
              const createdAtLabel = formatFirestoreTimestamp(raw.createdAt, 'Hoy');
              const actualizado = String(raw.actualizadoLabel || formatFirestoreTimestamp(raw.updatedAt, 'Hoy'));
              const historialBasico = normalizeHistory(
                raw.historialBasico as AdaptedMaterial['historialBasico'],
                autor
              );

              if (tipo === 'Material adaptado') {
                const adObj: AdaptedMaterial = {
                  id,
                  institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                  authorUid: String(raw.authorUid || ownerUid),
                  authorName: autor,
                  titulo: String(raw.titulo || 'Material adaptado'),
                  archivoNombre: String(details.archivoNombre || 'documento.pdf'),
                  curso: String(raw.curso || '2.º ESO'),
                  asignatura: String(raw.asignatura || 'General'),
                  tipoAdaptacion: String(
                    details.tipoAdaptacion || 'Adaptar para estudiantes con dificultades de lectura'
                  ),
                  edadONivelLectura: details.edadONivelLectura
                    ? String(details.edadONivelLectura)
                    : undefined,
                  instruccionesPersonalizadas: details.instruccionesPersonalizadas
                    ? String(details.instruccionesPersonalizadas)
                    : undefined,
                  etiquetaCorta: String(details.etiquetaCorta || 'Adaptado'),
                  textoOriginal: String(details.textoOriginal || ''),
                  textoAdaptado: details.textoAdaptado ? String(details.textoAdaptado) : undefined,
                  seccionesAdaptadas: Array.isArray(details.seccionesAdaptadas)
                    ? (details.seccionesAdaptadas as AdaptedMaterial['seccionesAdaptadas'])
                    : [],
                  notaDocente: String(details.notaDocente || ''),
                  estado,
                  autor,
                  ownerUid,
                  reviewComment: raw.reviewComment ? String(raw.reviewComment) : undefined,
                  reviewedBy: raw.reviewedBy ? String(raw.reviewedBy) : undefined,
                  seccionesPorCorregir: Array.isArray(raw.seccionesPorCorregir)
                    ? sanitizeSectionFlags(raw.seccionesPorCorregir as SectionCorrectionFlag[])
                    : [],
                  reglasConsideradas: Array.isArray(details.reglasConsideradas)
                    ? (details.reglasConsideradas as AppliedRuleNotice[])
                    : undefined,
                  requisitosRevision: Array.isArray(details.requisitosRevision)
                    ? (details.requisitosRevision as ReviewRequirementNotice[])
                    : undefined,
                  createdAtLabel,
                  actualizado,
                  historialBasico,
                };
                const aIdx = nextAdaptations.findIndex((a) => a.id === id);
                if (aIdx >= 0) nextAdaptations[aIdx] = adObj;
                else nextAdaptations.unshift(adObj);
              }

              if (tipo === 'Documento curricular') {
                const isActiveDoc =
                  typeof details.activo === 'boolean' ? details.activo : estado !== 'Archivado';
                const refDoc: ReferenceDocumentEntry = {
                  id,
                  institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                  titulo: String(raw.titulo || 'Documento de referencia'),
                  curso: String(raw.curso || details.ambito || 'Centro completo'),
                  archivoNombre: details.archivoNombre ? String(details.archivoNombre) : undefined,
                  resumen: details.resumen ? String(details.resumen) : undefined,
                  autor,
                  ownerUid,
                  estado,
                  activo: isActiveDoc,
                  createdAtLabel,
                  actualizado,
                  historialBasico,
                };
                const dIdx = nextRefDocs.findIndex((d) => d.id === id);
                if (dIdx >= 0) nextRefDocs[dIdx] = refDoc;
                else nextRefDocs.unshift(refDoc);
              }

              const matFlags = Array.isArray(raw.seccionesPorCorregir)
                ? sanitizeSectionFlags(raw.seccionesPorCorregir as SectionCorrectionFlag[])
                : [];

              const libItem: LibraryResource = {
                id: `lib-${id}`,
                institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                titulo: String(raw.titulo || 'Material'),
                codigo: raw.codigo ? String(raw.codigo) : undefined,
                tipo,
                curso: String(raw.curso || '2.º ESO'),
                asignatura: String(raw.asignatura || 'General'),
                autor,
                ownerUid,
                estado,
                reviewComment: raw.reviewComment ? String(raw.reviewComment) : undefined,
                reviewedBy: raw.reviewedBy ? String(raw.reviewedBy) : undefined,
                seccionesPorCorregir: matFlags,
                createdAtLabel,
                actualizado,
                linkedId: id,
                historialBasico,
              };
              const lIdx = nextLib.findIndex((l) => l.linkedId === id);
              if (lIdx >= 0) nextLib[lIdx] = libItem;
              else nextLib.unshift(libItem);

              const revIdx = nextPending.findIndex((r) => r.linkedId === id);
              if (isPendingReviewStatus(estado) && tipo === 'Material adaptado') {
                const revItem: PendingReviewItem = {
                  id: `rev-${id}`,
                  resourceId: `lib-${id}`,
                  titulo: `Material adaptado: ${libItem.titulo}`,
                  autor,
                  ownerUid,
                  detalle: `${autor} · ${libItem.asignatura} ${libItem.curso} · ${actualizado}`,
                  fecha: actualizado,
                  targetScreen: 'material-adapter',
                  linkedId: id,
                  estado,
                  reviewComment: libItem.reviewComment,
                  seccionesPorCorregir: matFlags,
                };
                if (revIdx >= 0) nextPending[revIdx] = revItem;
                else nextPending.unshift(revItem);
              } else if (revIdx >= 0) {
                nextPending.splice(revIdx, 1);
              }
            });

            return {
              ...prev,
              adaptations: nextAdaptations,
              referenceDocuments: nextRefDocs,
              library: nextLib,
              pendingReviews: nextPending,
            };
          });
        };

        const matQ1 = isBootstrap
          ? collection(db, 'materials')
          : query(collection(db, 'materials'), where('ownerUid', '==', fbUser.uid));
        unsubs.push(
          onSnapshot(
            matQ1,
            (snap) => syncRemoteMaterials(snap.docs.map((d) => d.data() as Record<string, unknown>)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'materials')
          )
        );
        if (!isBootstrap) {
          const matQ2 =
            resolvedRole === 'coordinador' || resolvedRole === 'administrador'
              ? query(
                  collection(db, 'materials'),
                  where('estado', 'in', ['Aprobado', 'En revisión', 'Pendiente de revisión', 'Devuelto para cambios'])
                )
              : query(collection(db, 'materials'), where('estado', '==', 'Aprobado'));
          unsubs.push(
            onSnapshot(
              matQ2,
              (snap) => syncRemoteMaterials(snap.docs.map((d) => d.data() as Record<string, unknown>)),
              (err) => handleFirestoreError(err, OperationType.LIST, 'materials')
            )
          );
        }

        // 12. Review Comments listener
        const cmtQuery = isBootstrap
          ? collection(db, 'reviewComments')
          : resolvedRole === 'coordinador' || resolvedRole === 'administrador'
          ? query(collection(db, 'reviewComments'), where('visibility', '==', 'reviewers'))
          : query(collection(db, 'reviewComments'), where('targetOwnerUid', '==', fbUser.uid));

        unsubs.push(
          onSnapshot(
            cmtQuery,
            (snap) => {
              if (!snap.empty) {
                const list: ReviewComment[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                    authorUid: String(data.authorUid || ''),
                    autor: String(data.authorName || 'Coordinación'),
                    rol: (data.authorRole as UserRole) || 'coordinador',
                    targetCollection:
                      (data.targetCollection as ReviewComment['targetCollection']) || 'lessonPlans',
                    targetId: String(data.targetId || ''),
                    targetOwnerUid: String(data.targetOwnerUid || ''),
                    targetTitle: String(data.targetTitle || 'Material'),
                    texto: String(data.texto || ''),
                    fecha: formatFirestoreTimestamp(data.createdAt, 'Hoy'),
                    accion: (data.accion as ReviewComment['accion']) || 'comentario',
                    seccionesPorCorregir: Array.isArray(data.seccionesPorCorregir)
                      ? sanitizeSectionFlags(data.seccionesPorCorregir as SectionCorrectionFlag[])
                      : [],
                    estado: (data.estado as ReviewComment['estado']) || 'Activo',
                    createdAtLabel: formatFirestoreTimestamp(data.createdAt, 'Hoy'),
                    updatedAtLabel: formatFirestoreTimestamp(data.updatedAt, 'Hoy'),
                    historialBasico: normalizeHistory(
                      data.historialBasico as ReviewComment['historialBasico'],
                      String(data.authorName || 'Coordinación')
                    ),
                  };
                });
                setState((prev) => ({
                  ...prev,
                  reviewComments: [
                    ...list,
                    ...INITIAL_REVIEW_COMMENTS.filter((c) => !list.some((r) => r.id === c.id)),
                  ],
                }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'reviewComments')
          )
        );

        // 13. Version History listeners
        const syncVersions = (docs: Array<Record<string, unknown>>) => {
          if (docs.length === 0) return;
          setState((prev) => {
            const next = [...prev.versionHistory];
            docs.forEach((raw) => {
              const id = String(raw.id);
              const entry: VersionHistoryEntry = {
                id,
                institutionId: String(raw.institutionId || DEFAULT_INSTITUTION_ID),
                authorUid: String(raw.authorUid || ''),
                authorName: String(raw.authorName || 'Usuario'),
                entityType: (raw.entityType as VersionHistoryEntry['entityType']) || 'planificacion',
                entityId: String(raw.entityId || ''),
                entityTitle: String(raw.entityTitle || ''),
                targetOwnerUid: String(raw.targetOwnerUid || ''),
                versionNumber: Number(raw.versionNumber || 1),
                changeSummary: String(raw.changeSummary || ''),
                estado: (raw.estado as VersionHistoryEntry['estado']) || 'Borrador',
                snapshot: (raw.snapshot as Record<string, unknown>) || {},
                createdAtLabel: formatFirestoreTimestamp(raw.createdAt, 'Hoy'),
                updatedAtLabel: formatFirestoreTimestamp(raw.updatedAt, 'Hoy'),
                historialBasico: normalizeHistory(
                  raw.historialBasico as VersionHistoryEntry['historialBasico'],
                  String(raw.authorName || 'Usuario')
                ),
              };
              const idx = next.findIndex((v) => v.id === id);
              if (idx >= 0) next[idx] = entry;
              else next.unshift(entry);
            });
            return { ...prev, versionHistory: next.slice(0, 100) };
          });
        };

        const verQ1 = isBootstrap
          ? collection(db, 'versionHistory')
          : query(collection(db, 'versionHistory'), where('targetOwnerUid', '==', fbUser.uid));
        unsubs.push(
          onSnapshot(
            verQ1,
            (snap) => syncVersions(snap.docs.map((d) => d.data() as Record<string, unknown>)),
            (err) => handleFirestoreError(err, OperationType.LIST, 'versionHistory')
          )
        );
        if (!isBootstrap) {
          const verQ2 =
            resolvedRole === 'coordinador' || resolvedRole === 'administrador'
              ? query(
                  collection(db, 'versionHistory'),
                  where('estado', 'in', ['Aprobado', 'En revisión', 'Pendiente de revisión', 'Devuelto para cambios'])
                )
              : query(collection(db, 'versionHistory'), where('estado', '==', 'Aprobado'));
          unsubs.push(
            onSnapshot(
              verQ2,
              (snap) => syncVersions(snap.docs.map((d) => d.data() as Record<string, unknown>)),
              (err) => handleFirestoreError(err, OperationType.LIST, 'versionHistory')
            )
          );
        }

        // 14. Audit logs listener
        unsubs.push(
          onSnapshot(
            query(collection(db, 'auditLogs'), where('visibility', '==', 'staff')),
            (snap) => {
              if (!snap.empty) {
                const logs: AuditLogEntry[] = snap.docs.map((d) => {
                  const data = d.data() as AuditLogEntry;
                  return {
                    id: d.id,
                    actorUid: data.actorUid,
                    actor: data.actor,
                    accion: data.accion,
                    fecha: data.fecha,
                  };
                });
                setState((prev) => ({
                  ...prev,
                  auditLog: [
                    ...logs,
                    ...INITIAL_AUDIT_LOG.filter((a) => !logs.some((l) => l.id === a.id)),
                  ],
                }));
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
          )
        );

        // 15. Teacher Review Notifications listener
        const notifQuery = isBootstrap
          ? collection(db, 'notifications')
          : query(collection(db, 'notifications'), where('recipientUid', '==', fbUser.uid));
        unsubs.push(
          onSnapshot(
            notifQuery,
            (snap) => {
              if (!snap.empty) {
                const remoteNotifs: TeacherNotification[] = snap.docs.map((d) => {
                  const data = d.data() as Record<string, unknown>;
                  return {
                    id: String(data.id || d.id),
                    institutionId: String(data.institutionId || DEFAULT_INSTITUTION_ID),
                    recipientUid: String(data.recipientUid || ''),
                    recipientName: String(data.recipientName || 'Docente'),
                    actorUid: String(data.actorUid || ''),
                    actorName: String(data.actorName || 'Coordinación Académica'),
                    resourceId: String(data.resourceId || ''),
                    resourceType:
                      (data.resourceType as TeacherNotification['resourceType']) || 'Planificación',
                    resourceTitle: String(data.resourceTitle || 'Material'),
                    targetScreen:
                      (data.targetScreen as TeacherNotification['targetScreen']) || 'plan-editor',
                    decision: (data.decision as TeacherNotification['decision']) || 'aprobado',
                    newStatus: (data.newStatus as ResourceStatus) || 'Aprobado',
                    message: String(data.message || ''),
                    flaggedSectionsCount: Number(data.flaggedSectionsCount || 0),
                    leida: Boolean(data.leida),
                    createdAtLabel: String(
                      data.createdAtLabel || formatFirestoreTimestamp(data.createdAt, 'Hoy')
                    ),
                    readAtLabel: data.readAtLabel ? String(data.readAtLabel) : undefined,
                  };
                });
                setState((prev) => {
                  const remoteIds = new Set(remoteNotifs.map((n) => n.id));
                  return {
                    ...prev,
                    notifications: [
                      ...remoteNotifs,
                      ...prev.notifications.filter((n) => !remoteIds.has(n.id)),
                    ].slice(0, 60),
                  };
                });
              }
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
          )
        );

        // Finalize authenticated state + route to role default if on login
        setState((prev) => {
          const parsedHash = parseHashRoute(window.location.hash);
          const defaultTarget = getDefaultScreenForRole(resolvedRole);
          const shouldStayOnHash = parsedHash && parsedHash.screen !== 'login';
          const nextScreen = shouldStayOnHash ? parsedHash.screen : defaultTarget.screen;
          const nextAnchor = shouldStayOnHash ? parsedHash.anchor || null : defaultTarget.anchor || null;

          if (!shouldStayOnHash) {
            window.location.hash = getHashForRoute(nextScreen, nextAnchor);
          }

          return {
            ...prev,
            authStatus: 'authenticated',
            isAuthenticated: true,
            isDemoSession: false,
            lastLogoutNotice: false,
            authError: null,
            user: profile,
            currentScreen: prev.currentScreen === 'login' ? nextScreen : prev.currentScreen,
            activeSectionAnchor:
              prev.currentScreen === 'login' ? nextAnchor : prev.activeSectionAnchor,
          };
        });
      } catch (err) {
        setState((prev) => ({
          ...prev,
          authStatus: 'signed_out',
          isAuthenticated: false,
          isDemoSession: false,
          authError:
            err instanceof Error
              ? err.message
              : 'No se pudo validar tu perfil institucional.',
        }));
      }
    });

    return () => {
      clearSubs();
      unsubAuth();
    };
  }, []);

  const effectiveRole: UserRole =
    state.user.role === 'administrador' && state.rolePreview ? state.rolePreview : state.user.role;

  const activeInstitution =
    state.institutions.find((i) => i.id === state.user.institutionId) ||
    state.institutions[0] ||
    INITIAL_INSTITUTIONS[0];

  const navigate: AulaNexoContextValue['navigate'] = (screen, opts) => {
    const nextHash = getHashForRoute(screen, opts?.anchor);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setState((prev) => ({
      ...prev,
      currentScreen: screen,
      activeSectionAnchor: opts?.anchor || null,
      activePlanId: opts?.planId || prev.activePlanId,
      activeEvaluationId: opts?.evalId || prev.activeEvaluationId,
      activeAdaptationId: opts?.adaptationId || prev.activeAdaptationId,
    }));
  };

  const loginWithGoogle = async () => {
    setState((prev) => ({ ...prev, authError: null, lastLogoutNotice: false }));
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      let friendly = 'No se pudo completar el inicio de sesión con Google.';
      if (msg.includes('popup-closed-by-user')) {
        friendly = 'Se cerró la ventana de acceso antes de completar la autenticación.';
      } else if (msg.includes('popup-blocked')) {
        friendly =
          'El navegador bloqueó la ventana emergente de acceso. Permite ventanas emergentes e inténtalo de nuevo.';
      }
      setState((prev) => ({ ...prev, authError: friendly }));
    }
  };

  const enterDemoRole = (role: UserRole) => {
    const profile = getDemoProfileForRole(role);
    const dest = getDefaultScreenForRole(role);
    window.location.hash = getHashForRoute(dest.screen, dest.anchor);
    setState((prev) => ({
      ...prev,
      isDemoSession: true,
      isAuthenticated: true,
      authStatus: 'authenticated',
      lastLogoutNotice: false,
      authError: null,
      rolePreview: null,
      user: profile,
      currentScreen: dest.screen,
      activeSectionAnchor: dest.anchor || null,
    }));
  };

  const logout = async () => {
    await signOut(auth);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    window.location.hash = '#/login';
    setState((prev) => ({
      ...prev,
      isAuthenticated: false,
      isDemoSession: false,
      authStatus: 'signed_out',
      lastLogoutNotice: true,
      rolePreview: null,
      user: TEACHER_PROFILE,
      currentScreen: 'login',
      activeSectionAnchor: null,
      institutions: INITIAL_INSTITUTIONS,
      plans: INITIAL_PLANS,
      activePlanId: INITIAL_PLANS[0].id,
      evaluations: INITIAL_EVALUATIONS,
      activeEvaluationId: INITIAL_EVALUATIONS[0].id,
      rubrics: INITIAL_RUBRICS,
      adaptations: INITIAL_ADAPTATIONS,
      activeAdaptationId: INITIAL_ADAPTATIONS[0].id,
      library: INITIAL_LIBRARY,
      upcomingClasses: INITIAL_UPCOMING_CLASSES,
      notices: INITIAL_NOTICES,
      pendingReviews: INITIAL_PENDING_REVIEWS,
      teachers: INITIAL_TEACHERS,
      managedUsers: INITIAL_MANAGED_USERS,
      courses: INITIAL_COURSES,
      subjects: INITIAL_SUBJECTS,
      institutionalRules: INITIAL_INSTITUTIONAL_RULES,
      templates: INITIAL_TEMPLATES,
      referenceDocuments: INITIAL_REFERENCE_DOCUMENTS,
      reviewComments: INITIAL_REVIEW_COMMENTS,
      notifications: INITIAL_TEACHER_NOTIFICATIONS,
      versionHistory: INITIAL_VERSION_HISTORY,
      auditLog: INITIAL_AUDIT_LOG,
      rulesConfig: INITIAL_RULES_CONFIG,
    }));
  };

  const setRolePreview = (role: UserRole | null) => {
    if (state.isDemoSession) {
      const nextRole: UserRole = role || 'docente';
      const profile = getDemoProfileForRole(nextRole);
      setState((prev) => ({
        ...prev,
        user: profile,
        rolePreview: null,
      }));
      return;
    }
    if (state.user.role !== 'administrador') return;
    setState((prev) => ({
      ...prev,
      rolePreview: role === 'administrador' ? null : role,
    }));
  };

  const clearAuthError = () => {
    setState((prev) => ({ ...prev, authError: null }));
  };

  // --- Lesson Plans CRUD ---
  const savePlan = (updated: LessonPlan) => {
    const nextHistory = appendBasicHistory(
      updated.historialBasico,
      state.user.name,
      'Edición guardada en planificación'
    );
    const withMeta: LessonPlan = {
      ...updated,
      institutionId: updated.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: updated.authorUid || state.user.uid,
      authorName: updated.authorName || updated.autor || state.user.name,
      ownerUid: updated.ownerUid || state.user.uid,
      createdAtLabel: updated.createdAtLabel || 'Hoy',
      actualizado: 'Ahora mismo',
      historialBasico: nextHistory,
    };

    setState((prev) => {
      const plans = prev.plans.map((p) => (p.id === withMeta.id ? withMeta : p));
      const libraryExists = prev.library.some((l) => l.linkedId === withMeta.id);
      const library = libraryExists
        ? prev.library.map((l) =>
            l.linkedId === withMeta.id
              ? {
                  ...l,
                  titulo: withMeta.titulo,
                  curso: withMeta.curso,
                  asignatura: withMeta.asignatura,
                  estado: withMeta.estado,
                  ownerUid: withMeta.ownerUid,
                  actualizado: 'Ahora mismo',
                  historialBasico: nextHistory,
                }
              : l
          )
        : [
            {
              id: `lib-${withMeta.id}`,
              institutionId: withMeta.institutionId,
              titulo: withMeta.titulo,
              tipo: 'Planificación' as const,
              curso: withMeta.curso,
              asignatura: withMeta.asignatura,
              autor: withMeta.autor,
              ownerUid: withMeta.ownerUid,
              estado: withMeta.estado,
              createdAtLabel: withMeta.createdAtLabel,
              actualizado: 'Ahora mismo',
              linkedId: withMeta.id,
              historialBasico: nextHistory,
            },
            ...prev.library,
          ];
      return { ...prev, plans, library };
    });

    void persistLessonPlan(withMeta);
    recordVersionSnapshot({
      entityType: 'planificacion',
      entityId: withMeta.id,
      entityTitle: withMeta.titulo,
      targetOwnerUid: withMeta.ownerUid,
      changeSummary: 'Actualización de contenido de planificación.',
      estado: withMeta.estado,
      snapshot: {
        curso: withMeta.curso,
        asignatura: withMeta.asignatura,
        plantilla: withMeta.plantilla,
        cumplimiento: withMeta.cumplimiento,
      },
    });
  };

  const addGeneratedPlan = (plan: LessonPlan) => {
    const initialEstado: ResourceStatus = plan.estado || 'Pendiente de revisión';
    const withMeta: LessonPlan = {
      ...plan,
      estado: initialEstado,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      ownerUid: state.user.uid,
      autor: state.user.name,
      createdAtLabel: 'Hoy',
      actualizado: 'Ahora mismo',
      historialBasico: [
        {
          fecha: nowTimeLabel(),
          autor: state.user.name,
          accion: `Generada con Gemini y guardada como ${initialEstado} (${plan.plantilla})`,
        },
      ],
    };

    setState((prev) => {
      const needsReview = initialEstado === 'En revisión' || initialEstado === 'Pendiente de revisión';
      const pendingReviews =
        needsReview && !prev.pendingReviews.some((r) => r.linkedId === withMeta.id)
          ? [
              {
                id: `rev-${withMeta.id}`,
                resourceId: `lib-${withMeta.id}`,
                titulo: `Planificación: ${withMeta.titulo}`,
                autor: withMeta.autor,
                ownerUid: withMeta.ownerUid,
                detalle: `${withMeta.autor} · ${withMeta.asignatura} ${withMeta.curso} · Ahora mismo`,
                fecha: 'Hoy',
                targetScreen: 'plan-editor' as ScreenId,
                linkedId: withMeta.id,
              },
              ...prev.pendingReviews,
            ]
          : prev.pendingReviews;

      return {
        ...prev,
        plans: [withMeta, ...prev.plans],
        activePlanId: withMeta.id,
        library: [
          {
            id: `lib-${withMeta.id}`,
            institutionId: withMeta.institutionId,
            titulo: withMeta.titulo,
            tipo: 'Planificación',
            curso: withMeta.curso,
            asignatura: withMeta.asignatura,
            autor: withMeta.autor,
            ownerUid: withMeta.ownerUid,
            estado: withMeta.estado,
            createdAtLabel: withMeta.createdAtLabel,
            actualizado: 'Ahora mismo',
            linkedId: withMeta.id,
            historialBasico: withMeta.historialBasico,
          },
          ...prev.library,
        ],
        pendingReviews,
        currentScreen: 'plan-editor',
        activeSectionAnchor: null,
      };
    });

    void persistLessonPlan(withMeta, true);
    recordVersionSnapshot({
      entityType: 'planificacion',
      entityId: withMeta.id,
      entityTitle: withMeta.titulo,
      targetOwnerUid: withMeta.ownerUid,
      changeSummary: `Planificación creada (${withMeta.curso} · ${withMeta.asignatura}).`,
      estado: withMeta.estado,
      snapshot: {
        curso: withMeta.curso,
        asignatura: withMeta.asignatura,
        plantilla: withMeta.plantilla,
      },
    });
    window.location.hash = '#/planificaciones/editor';
  };

  const submitPlanForReview = (planId: string, overridePlan?: LessonPlan) => {
    const target = overridePlan || state.plans.find((p) => p.id === planId);
    if (!target) return;
    const nextHistory = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      target.estado === 'Devuelto para cambios'
        ? 'Reenviada a Coordinación tras correcciones'
        : 'Enviada a revisión de Coordinación Académica'
    );
    const updatedPlan: LessonPlan = {
      ...target,
      institutionId: target.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: target.authorUid || state.user.uid,
      authorName: target.authorName || target.autor,
      ownerUid: target.ownerUid || state.user.uid,
      estado: 'Pendiente de revisión',
      actualizado: 'Enviada hoy',
      historialBasico: nextHistory,
    };

    const newRevItem: PendingReviewItem = {
      id: `rev-${planId}`,
      resourceId: `lib-${planId}`,
      titulo: `Planificación: ${updatedPlan.titulo}`,
      autor: updatedPlan.autor,
      ownerUid: updatedPlan.ownerUid,
      detalle: `${updatedPlan.autor} · ${updatedPlan.asignatura} ${updatedPlan.curso} · Enviado hoy`,
      fecha: 'Hoy',
      targetScreen: 'plan-editor',
      linkedId: planId,
      estado: 'Pendiente de revisión',
      reviewComment: updatedPlan.reviewComment,
      seccionesPorCorregir: updatedPlan.seccionesPorCorregir,
    };

    setState((prev) => {
      const plans = prev.plans.map((p) => (p.id === planId ? updatedPlan : p));
      const library = prev.library.map((l) =>
        l.linkedId === planId
          ? {
              ...l,
              titulo: updatedPlan.titulo,
              curso: updatedPlan.curso,
              asignatura: updatedPlan.asignatura,
              estado: 'Pendiente de revisión' as ResourceStatus,
              actualizado: 'Enviada hoy',
              historialBasico: nextHistory,
            }
          : l
      );
      const pendingReviews = [
        newRevItem,
        ...prev.pendingReviews.filter((r) => r.linkedId !== planId),
      ];
      return { ...prev, plans, library, pendingReviews };
    });

    void persistLessonPlan(updatedPlan);
    recordVersionSnapshot({
      entityType: 'planificacion',
      entityId: updatedPlan.id,
      entityTitle: updatedPlan.titulo,
      targetOwnerUid: updatedPlan.ownerUid,
      changeSummary: 'Enviada a revisión de Coordinación (Pendiente de revisión).',
      estado: 'Pendiente de revisión',
      snapshot: { curso: updatedPlan.curso, asignatura: updatedPlan.asignatura },
    });
  };

  const archivePlan = (planId: string) => {
    const target = state.plans.find((p) => p.id === planId);
    if (!target) return;
    const nextHistory = appendBasicHistory(target.historialBasico, state.user.name, 'Planificación archivada');
    const updatedPlan: LessonPlan = {
      ...target,
      estado: 'Archivado',
      actualizado: 'Archivada hoy',
      historialBasico: nextHistory,
    };

    setState((prev) => ({
      ...prev,
      plans: prev.plans.map((p) => (p.id === planId ? updatedPlan : p)),
      library: prev.library.map((l) =>
        l.linkedId === planId ? { ...l, estado: 'Archivado', actualizado: 'Archivada hoy', historialBasico: nextHistory } : l
      ),
      currentScreen: 'library',
      activeSectionAnchor: null,
    }));
    window.location.hash = '#/biblioteca';

    void persistLessonPlan(updatedPlan);
    recordVersionSnapshot({
      entityType: 'planificacion',
      entityId: updatedPlan.id,
      entityTitle: updatedPlan.titulo,
      targetOwnerUid: updatedPlan.ownerUid,
      changeSummary: 'Planificación archivada en biblioteca institucional.',
      estado: 'Archivado',
      snapshot: { curso: updatedPlan.curso, asignatura: updatedPlan.asignatura },
    });
  };

  // --- Evaluations & Rubrics CRUD ---
  const saveRubric = (rubric: RubricEntity) => {
    const nextHistory = appendBasicHistory(rubric.historialBasico, state.user.name, 'Rúbrica actualizada');
    const withMeta: RubricEntity = {
      ...rubric,
      institutionId: rubric.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: rubric.authorUid || state.user.uid,
      authorName: rubric.authorName || state.user.name,
      ownerUid: rubric.ownerUid || state.user.uid,
      updatedAtLabel: nowTimeLabel(),
      historialBasico: nextHistory,
    };

    setState((prev) => {
      const exists = prev.rubrics.some((r) => r.id === withMeta.id);
      const rubrics = exists
        ? prev.rubrics.map((r) => (r.id === withMeta.id ? withMeta : r))
        : [withMeta, ...prev.rubrics];
      return { ...prev, rubrics };
    });

    void persistRubric(withMeta);
    recordVersionSnapshot({
      entityType: 'rubrica',
      entityId: withMeta.id,
      entityTitle: withMeta.titulo,
      targetOwnerUid: withMeta.ownerUid,
      changeSummary: `Rúbrica actualizada (${withMeta.criterios.length} criterios).`,
      estado: withMeta.estado,
      snapshot: { criterios: withMeta.criterios.length, evaluationId: withMeta.evaluationId || '' },
    });
  };

  const saveEvaluation = (updated: Evaluation) => {
    const nextHistory = appendBasicHistory(updated.historialBasico, state.user.name, 'Evaluación actualizada');
    const rubricId = updated.rubricId || `rub-${updated.id}`;
    const withMeta: Evaluation = {
      ...updated,
      institutionId: updated.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: updated.authorUid || state.user.uid,
      authorName: updated.authorName || updated.autor || state.user.name,
      ownerUid: updated.ownerUid || state.user.uid,
      rubricId: updated.rubrica.length > 0 ? rubricId : updated.rubricId,
      createdAtLabel: updated.createdAtLabel || 'Hoy',
      actualizado: 'Ahora mismo',
      historialBasico: nextHistory,
    };

    setState((prev) => {
      const evaluations = prev.evaluations.map((e) => (e.id === withMeta.id ? withMeta : e));
      const existsInLib = prev.library.some((l) => l.linkedId === withMeta.id);
      const library = existsInLib
        ? prev.library.map((l) =>
            l.linkedId === withMeta.id
              ? {
                  ...l,
                  titulo: withMeta.titulo,
                  curso: withMeta.curso,
                  asignatura: withMeta.asignatura,
                  estado: withMeta.estado,
                  ownerUid: withMeta.ownerUid,
                  actualizado: 'Ahora mismo',
                  historialBasico: nextHistory,
                }
              : l
          )
        : [
            {
              id: `lib-${withMeta.id}`,
              institutionId: withMeta.institutionId,
              titulo: withMeta.titulo,
              tipo: 'Evaluación' as const,
              curso: withMeta.curso,
              asignatura: withMeta.asignatura,
              autor: withMeta.autor,
              ownerUid: withMeta.ownerUid,
              estado: withMeta.estado,
              createdAtLabel: withMeta.createdAtLabel,
              actualizado: 'Ahora mismo',
              linkedId: withMeta.id,
              historialBasico: nextHistory,
            },
            ...prev.library,
          ];
      return { ...prev, evaluations, library };
    });

    void persistEvaluation(withMeta);
    if (withMeta.rubrica.length > 0) {
      saveRubric({
        id: rubricId,
        institutionId: withMeta.institutionId,
        authorUid: withMeta.authorUid,
        authorName: withMeta.authorName,
        ownerUid: withMeta.ownerUid || state.user.uid,
        titulo: `Rúbrica: ${withMeta.titulo}`,
        evaluationId: withMeta.id,
        asignatura: withMeta.asignatura,
        curso: withMeta.curso,
        criterios: withMeta.rubrica,
        estado: withMeta.estado,
        createdAtLabel: withMeta.createdAtLabel,
        updatedAtLabel: nowTimeLabel(),
        historialBasico: nextHistory,
      });
    }

    recordVersionSnapshot({
      entityType: 'evaluacion',
      entityId: withMeta.id,
      entityTitle: withMeta.titulo,
      targetOwnerUid: withMeta.ownerUid,
      changeSummary: `Evaluación guardada (${withMeta.preguntas.length} preguntas).`,
      estado: withMeta.estado,
      snapshot: {
        preguntas: withMeta.preguntas.length,
        rubricId: withMeta.rubricId || '',
        dificultad: withMeta.dificultad,
      },
    });
  };

  const addGeneratedEvaluation = (evaluation: Evaluation) => {
    const rubricId = evaluation.rubrica.length > 0 ? `rub-${evaluation.id}` : undefined;
    const initialEstado: ResourceStatus = evaluation.estado || 'Pendiente de revisión';
    const withMeta: Evaluation = {
      ...evaluation,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      ownerUid: state.user.uid,
      autor: state.user.name,
      estado: initialEstado,
      rubricId,
      createdAtLabel: 'Hoy',
      actualizado: 'Ahora mismo',
      historialBasico: [
        {
          fecha: nowTimeLabel(),
          autor: state.user.name,
          accion: `Evaluación generada con Gemini (${evaluation.preguntas.length} preguntas) · ${initialEstado}`,
        },
      ],
    };

    const pendingItem: PendingReviewItem | null =
      initialEstado === 'Pendiente de revisión' || initialEstado === 'En revisión'
        ? {
            id: `rev-${withMeta.id}`,
            resourceId: `lib-${withMeta.id}`,
            titulo: `Evaluación: ${withMeta.titulo}`,
            autor: withMeta.autor,
            ownerUid: withMeta.ownerUid,
            detalle: `${withMeta.autor} · ${withMeta.asignatura} ${withMeta.curso} · Generada hoy`,
            fecha: 'Hoy',
            targetScreen: 'evaluation-viewer',
            linkedId: withMeta.id,
          }
        : null;

    setState((prev) => ({
      ...prev,
      evaluations: [withMeta, ...prev.evaluations],
      activeEvaluationId: withMeta.id,
      library: [
        {
          id: `lib-${withMeta.id}`,
          institutionId: withMeta.institutionId,
          titulo: withMeta.titulo,
          tipo: 'Evaluación',
          curso: withMeta.curso,
          asignatura: withMeta.asignatura,
          autor: withMeta.autor,
          ownerUid: withMeta.ownerUid,
          estado: withMeta.estado,
          createdAtLabel: withMeta.createdAtLabel,
          actualizado: 'Ahora mismo',
          linkedId: withMeta.id,
          historialBasico: withMeta.historialBasico,
        },
        ...prev.library,
      ],
      pendingReviews:
        pendingItem && !prev.pendingReviews.some((r) => r.linkedId === withMeta.id)
          ? [pendingItem, ...prev.pendingReviews]
          : prev.pendingReviews,
      currentScreen: 'evaluation-viewer',
      activeSectionAnchor: null,
    }));

    void persistEvaluation(withMeta, true);
    if (rubricId && withMeta.rubrica.length > 0) {
      const rubObj: RubricEntity = {
        id: rubricId,
        institutionId: withMeta.institutionId,
        authorUid: state.user.uid,
        authorName: state.user.name,
        ownerUid: state.user.uid,
        titulo: `Rúbrica: ${withMeta.titulo}`,
        evaluationId: withMeta.id,
        asignatura: withMeta.asignatura,
        curso: withMeta.curso,
        criterios: withMeta.rubrica,
        estado: withMeta.estado,
        createdAtLabel: 'Hoy',
        updatedAtLabel: nowTimeLabel(),
        historialBasico: withMeta.historialBasico,
      };
      setState((prev) => ({ ...prev, rubrics: [rubObj, ...prev.rubrics] }));
      void persistRubric(rubObj, true);
    }

    recordVersionSnapshot({
      entityType: 'evaluacion',
      entityId: withMeta.id,
      entityTitle: withMeta.titulo,
      targetOwnerUid: withMeta.ownerUid,
      changeSummary: `Evaluación generada y guardada como ${withMeta.estado} (${withMeta.preguntas.length} preguntas).`,
      estado: withMeta.estado,
      snapshot: { preguntas: withMeta.preguntas.length, rubricId: rubricId || '' },
    });
    window.location.hash = '#/evaluaciones/editor';
  };

  const submitEvaluationForReview = (evalId: string, overrideEval?: Evaluation) => {
    const target = overrideEval || state.evaluations.find((e) => e.id === evalId);
    if (!target) return;
    const nextHistory = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      target.estado === 'Devuelto para cambios'
        ? 'Evaluación reenviada a Coordinación tras correcciones'
        : 'Evaluación enviada a Coordinación para revisión'
    );
    const rubricId = target.rubricId || (target.rubrica.length > 0 ? `rub-${target.id}` : undefined);
    const updatedEval: Evaluation = {
      ...target,
      institutionId: target.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: target.authorUid || state.user.uid,
      authorName: target.authorName || target.autor,
      ownerUid: target.ownerUid || state.user.uid,
      rubricId,
      estado: 'Pendiente de revisión',
      actualizado: 'Enviada hoy',
      historialBasico: nextHistory,
    };

    const newRevItem: PendingReviewItem = {
      id: `rev-${evalId}`,
      resourceId: `lib-${evalId}`,
      titulo: `Evaluación: ${updatedEval.titulo}`,
      autor: updatedEval.autor,
      ownerUid: updatedEval.ownerUid,
      detalle: `${updatedEval.autor} · ${updatedEval.asignatura} ${updatedEval.curso} · Enviada hoy`,
      fecha: 'Hoy',
      targetScreen: 'evaluation-viewer',
      linkedId: evalId,
      estado: 'Pendiente de revisión',
      reviewComment: updatedEval.reviewComment,
      seccionesPorCorregir: updatedEval.seccionesPorCorregir,
    };

    setState((prev) => {
      const evaluations = prev.evaluations.map((e) => (e.id === evalId ? updatedEval : e));
      const library = prev.library.map((l) =>
        l.linkedId === evalId
          ? {
              ...l,
              titulo: updatedEval.titulo,
              curso: updatedEval.curso,
              asignatura: updatedEval.asignatura,
              estado: 'Pendiente de revisión' as ResourceStatus,
              actualizado: 'Enviada hoy',
              historialBasico: nextHistory,
            }
          : l
      );
      const pendingReviews = [
        newRevItem,
        ...prev.pendingReviews.filter((r) => r.linkedId !== evalId),
      ];
      return { ...prev, evaluations, library, pendingReviews };
    });

    void persistEvaluation(updatedEval);
    if (rubricId && updatedEval.rubrica.length > 0) {
      const existingRub = state.rubrics.find((r) => r.id === rubricId);
      const nextRub: RubricEntity = existingRub
        ? {
            ...existingRub,
            titulo: `Rúbrica: ${updatedEval.titulo}`,
            criterios: updatedEval.rubrica,
            estado: 'Pendiente de revisión',
            updatedAtLabel: nowTimeLabel(),
            historialBasico: nextHistory,
          }
        : {
            id: rubricId,
            institutionId: updatedEval.institutionId,
            authorUid: updatedEval.authorUid,
            authorName: updatedEval.authorName,
            ownerUid: updatedEval.ownerUid || state.user.uid,
            titulo: `Rúbrica: ${updatedEval.titulo}`,
            evaluationId: updatedEval.id,
            asignatura: updatedEval.asignatura,
            curso: updatedEval.curso,
            criterios: updatedEval.rubrica,
            estado: 'Pendiente de revisión',
            createdAtLabel: updatedEval.createdAtLabel,
            updatedAtLabel: nowTimeLabel(),
            historialBasico: nextHistory,
          };
      setState((prev) => {
        const exists = prev.rubrics.some((r) => r.id === rubricId);
        return {
          ...prev,
          rubrics: exists
            ? prev.rubrics.map((r) => (r.id === rubricId ? nextRub : r))
            : [nextRub, ...prev.rubrics],
        };
      });
      void persistRubric(nextRub);
    }
    recordVersionSnapshot({
      entityType: 'evaluacion',
      entityId: updatedEval.id,
      entityTitle: updatedEval.titulo,
      targetOwnerUid: updatedEval.ownerUid,
      changeSummary: 'Enviada a revisión de Coordinación (Pendiente de revisión).',
      estado: 'Pendiente de revisión',
      snapshot: { curso: updatedEval.curso, asignatura: updatedEval.asignatura },
    });
  };

  const archiveEvaluation = (evalId: string) => {
    const target = state.evaluations.find((e) => e.id === evalId);
    if (!target) return;
    const nextHistory = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      'Evaluación archivada'
    );
    const updatedEval: Evaluation = {
      ...target,
      estado: 'Archivado',
      actualizado: 'Archivada hoy',
      historialBasico: nextHistory,
    };

    setState((prev) => ({
      ...prev,
      evaluations: prev.evaluations.map((e) => (e.id === evalId ? updatedEval : e)),
      rubrics: prev.rubrics.map((r) =>
        r.id === target.rubricId || r.evaluationId === evalId
          ? { ...r, estado: 'Archivado', updatedAtLabel: nowTimeLabel(), historialBasico: nextHistory }
          : r
      ),
      library: prev.library.map((l) =>
        l.linkedId === evalId
          ? { ...l, estado: 'Archivado', actualizado: 'Archivada hoy', historialBasico: nextHistory }
          : l
      ),
      pendingReviews: prev.pendingReviews.filter((r) => r.linkedId !== evalId),
      currentScreen: 'library',
      activeSectionAnchor: null,
    }));
    window.location.hash = '#/biblioteca';

    void persistEvaluation(updatedEval);
    if (target.rubricId) {
      const rub = state.rubrics.find((r) => r.id === target.rubricId);
      if (rub) {
        void persistRubric({
          ...rub,
          estado: 'Archivado',
          updatedAtLabel: nowTimeLabel(),
          historialBasico: nextHistory,
        });
      }
    }
    recordVersionSnapshot({
      entityType: 'evaluacion',
      entityId: updatedEval.id,
      entityTitle: updatedEval.titulo,
      targetOwnerUid: updatedEval.ownerUid,
      changeSummary: 'Evaluación archivada en biblioteca institucional.',
      estado: 'Archivado',
      snapshot: { curso: updatedEval.curso, asignatura: updatedEval.asignatura },
    });
  };

  // --- Materials (Adapted Materials & Curricular Docs) ---
  const saveAdaptation = (adaptation: AdaptedMaterial) => {
    const nextHistory = appendBasicHistory(
      adaptation.historialBasico,
      state.user.name,
      'Material adaptado guardado'
    );
    const withMeta: AdaptedMaterial = {
      ...adaptation,
      institutionId: adaptation.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: adaptation.authorUid || state.user.uid,
      authorName: adaptation.authorName || adaptation.autor || state.user.name,
      ownerUid: adaptation.ownerUid || state.user.uid,
      createdAtLabel: adaptation.createdAtLabel || 'Hoy',
      actualizado: 'Ahora mismo',
      historialBasico: nextHistory,
    };

    setState((prev) => {
      const exists = prev.adaptations.some((a) => a.id === withMeta.id);
      const adaptations = exists
        ? prev.adaptations.map((a) => (a.id === withMeta.id ? withMeta : a))
        : [withMeta, ...prev.adaptations];

      const existsInLib = prev.library.some((l) => l.linkedId === withMeta.id);
      const library = existsInLib
        ? prev.library.map((l) =>
            l.linkedId === withMeta.id
              ? {
                  ...l,
                  titulo: withMeta.titulo,
                  curso: withMeta.curso,
                  asignatura: withMeta.asignatura,
                  estado: withMeta.estado,
                  ownerUid: withMeta.ownerUid,
                  actualizado: 'Ahora mismo',
                  historialBasico: nextHistory,
                }
              : l
          )
        : [
            {
              id: `lib-${withMeta.id}`,
              institutionId: withMeta.institutionId,
              titulo: withMeta.titulo,
              tipo: 'Material adaptado' as const,
              curso: withMeta.curso,
              asignatura: withMeta.asignatura,
              autor: withMeta.autor,
              ownerUid: withMeta.ownerUid,
              estado: withMeta.estado,
              createdAtLabel: withMeta.createdAtLabel,
              actualizado: 'Ahora mismo',
              linkedId: withMeta.id,
              historialBasico: nextHistory,
            },
            ...prev.library,
          ];

      return {
        ...prev,
        adaptations,
        activeAdaptationId: withMeta.id,
        library,
      };
    });

    void persistMaterial({
      id: withMeta.id,
      institutionId: withMeta.institutionId,
      tipo: 'Material adaptado',
      titulo: withMeta.titulo,
      curso: withMeta.curso,
      asignatura: withMeta.asignatura,
      authorUid: withMeta.authorUid,
      authorName: withMeta.authorName,
      ownerUid: withMeta.ownerUid || state.user.uid,
      estado: withMeta.estado,
      reviewComment: withMeta.reviewComment,
      reviewedBy: withMeta.reviewedBy,
      seccionesPorCorregir: withMeta.seccionesPorCorregir,
      actualizadoLabel: 'Ahora mismo',
      details: {
        archivoNombre: withMeta.archivoNombre,
        tipoAdaptacion: withMeta.tipoAdaptacion,
        edadONivelLectura: withMeta.edadONivelLectura,
        instruccionesPersonalizadas: withMeta.instruccionesPersonalizadas,
        etiquetaCorta: withMeta.etiquetaCorta,
        textoOriginal: withMeta.textoOriginal,
        textoAdaptado: withMeta.textoAdaptado,
        seccionesAdaptadas: withMeta.seccionesAdaptadas,
        notaDocente: withMeta.notaDocente,
        reglasConsideradas: withMeta.reglasConsideradas,
        requisitosRevision: withMeta.requisitosRevision,
      },
      historialBasico: nextHistory,
    });

    recordVersionSnapshot({
      entityType: 'material',
      entityId: withMeta.id,
      entityTitle: withMeta.titulo,
      targetOwnerUid: withMeta.ownerUid,
      changeSummary: `Material adaptado (${withMeta.tipoAdaptacion}).`,
      estado: withMeta.estado,
      snapshot: { curso: withMeta.curso, tipoAdaptacion: withMeta.tipoAdaptacion },
    });
  };

  const submitAdaptationForReview = (
    adaptationId: string,
    overrideAdaptation?: AdaptedMaterial
  ) => {
    const target = overrideAdaptation || state.adaptations.find((a) => a.id === adaptationId);
    if (!target) return;
    const nextHistory = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      target.estado === 'Devuelto para cambios'
        ? 'Material adaptado reenviado a Coordinación tras correcciones'
        : 'Enviado a revisión de Coordinación'
    );
    const updated: AdaptedMaterial = {
      ...target,
      institutionId: target.institutionId || state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: target.authorUid || state.user.uid,
      authorName: target.authorName || target.autor || state.user.name,
      ownerUid: target.ownerUid || state.user.uid,
      estado: 'Pendiente de revisión',
      actualizado: 'Enviado hoy',
      historialBasico: nextHistory,
    };

    const newRevItem: PendingReviewItem = {
      id: `rev-${adaptationId}`,
      resourceId: `lib-${adaptationId}`,
      titulo: `Material adaptado: ${updated.titulo}`,
      autor: updated.autor,
      ownerUid: updated.ownerUid || state.user.uid,
      detalle: `${updated.autor} · ${updated.asignatura} ${updated.curso} · Enviado hoy`,
      fecha: 'Hoy',
      targetScreen: 'material-adapter',
      linkedId: adaptationId,
      estado: 'Pendiente de revisión',
      reviewComment: updated.reviewComment,
      seccionesPorCorregir: updated.seccionesPorCorregir,
    };

    setState((prev) => {
      const exists = prev.adaptations.some((a) => a.id === updated.id);
      const adaptations = exists
        ? prev.adaptations.map((a) => (a.id === updated.id ? updated : a))
        : [updated, ...prev.adaptations];
      const existsInLib = prev.library.some((l) => l.linkedId === updated.id);
      const library = existsInLib
        ? prev.library.map((l) =>
            l.linkedId === updated.id
              ? {
                  ...l,
                  titulo: updated.titulo,
                  curso: updated.curso,
                  asignatura: updated.asignatura,
                  estado: 'Pendiente de revisión' as ResourceStatus,
                  actualizado: 'Enviado hoy',
                  historialBasico: nextHistory,
                }
              : l
          )
        : [
            {
              id: `lib-${updated.id}`,
              institutionId: updated.institutionId || DEFAULT_INSTITUTION_ID,
              titulo: updated.titulo,
              tipo: 'Material adaptado' as const,
              curso: updated.curso,
              asignatura: updated.asignatura,
              autor: updated.autor,
              ownerUid: updated.ownerUid,
              estado: 'Pendiente de revisión' as ResourceStatus,
              createdAtLabel: updated.createdAtLabel || 'Hoy',
              actualizado: 'Enviado hoy',
              linkedId: updated.id,
              historialBasico: nextHistory,
            },
            ...prev.library,
          ];
      return {
        ...prev,
        adaptations,
        activeAdaptationId: updated.id,
        library,
        pendingReviews: [
          newRevItem,
          ...prev.pendingReviews.filter((r) => r.linkedId !== adaptationId),
        ],
      };
    });

    void persistMaterial({
      id: updated.id,
      institutionId: updated.institutionId || DEFAULT_INSTITUTION_ID,
      tipo: 'Material adaptado',
      titulo: updated.titulo,
      curso: updated.curso,
      asignatura: updated.asignatura,
      authorUid: updated.authorUid,
      authorName: updated.authorName,
      ownerUid: updated.ownerUid || state.user.uid,
      estado: 'Pendiente de revisión',
      reviewComment: updated.reviewComment,
      reviewedBy: updated.reviewedBy,
      seccionesPorCorregir: updated.seccionesPorCorregir,
      actualizadoLabel: 'Enviado hoy',
      details: {
        archivoNombre: updated.archivoNombre,
        tipoAdaptacion: updated.tipoAdaptacion,
        edadONivelLectura: updated.edadONivelLectura,
        instruccionesPersonalizadas: updated.instruccionesPersonalizadas,
        etiquetaCorta: updated.etiquetaCorta,
        textoOriginal: updated.textoOriginal,
        textoAdaptado: updated.textoAdaptado,
        seccionesAdaptadas: updated.seccionesAdaptadas,
        notaDocente: updated.notaDocente,
        reglasConsideradas: updated.reglasConsideradas,
        requisitosRevision: updated.requisitosRevision,
      },
      historialBasico: nextHistory,
    });

    recordVersionSnapshot({
      entityType: 'material',
      entityId: updated.id,
      entityTitle: updated.titulo,
      targetOwnerUid: updated.ownerUid,
      changeSummary: 'Enviado a revisión de Coordinación (Pendiente de revisión).',
      estado: 'Pendiente de revisión',
      snapshot: { curso: updated.curso, tipoAdaptacion: updated.tipoAdaptacion },
    });
  };

  const archiveAdaptation = (adaptationId: string) => {
    const target = state.adaptations.find((a) => a.id === adaptationId);
    if (!target) return;
    const nextHistory = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      'Material adaptado archivado'
    );
    const updated: AdaptedMaterial = {
      ...target,
      estado: 'Archivado',
      actualizado: 'Archivado hoy',
      historialBasico: nextHistory,
    };

    setState((prev) => ({
      ...prev,
      adaptations: prev.adaptations.map((a) => (a.id === adaptationId ? updated : a)),
      library: prev.library.map((l) =>
        l.linkedId === adaptationId
          ? { ...l, estado: 'Archivado', actualizado: 'Archivado hoy', historialBasico: nextHistory }
          : l
      ),
      pendingReviews: prev.pendingReviews.filter((r) => r.linkedId !== adaptationId),
      currentScreen: 'library',
      activeSectionAnchor: null,
    }));
    window.location.hash = '#/biblioteca';

    void persistMaterial({
      id: updated.id,
      institutionId: updated.institutionId || DEFAULT_INSTITUTION_ID,
      tipo: 'Material adaptado',
      titulo: updated.titulo,
      curso: updated.curso,
      asignatura: updated.asignatura,
      authorUid: updated.authorUid,
      authorName: updated.authorName,
      ownerUid: updated.ownerUid || state.user.uid,
      estado: 'Archivado',
      reviewComment: updated.reviewComment,
      reviewedBy: updated.reviewedBy,
      seccionesPorCorregir: updated.seccionesPorCorregir,
      actualizadoLabel: 'Archivado hoy',
      details: {
        archivoNombre: updated.archivoNombre,
        tipoAdaptacion: updated.tipoAdaptacion,
        edadONivelLectura: updated.edadONivelLectura,
        instruccionesPersonalizadas: updated.instruccionesPersonalizadas,
        etiquetaCorta: updated.etiquetaCorta,
        textoOriginal: updated.textoOriginal,
        textoAdaptado: updated.textoAdaptado,
        seccionesAdaptadas: updated.seccionesAdaptadas,
        notaDocente: updated.notaDocente,
        reglasConsideradas: updated.reglasConsideradas,
        requisitosRevision: updated.requisitosRevision,
      },
      historialBasico: nextHistory,
    });

    recordVersionSnapshot({
      entityType: 'material',
      entityId: updated.id,
      entityTitle: updated.titulo,
      targetOwnerUid: updated.ownerUid,
      changeSummary: 'Material adaptado archivado en biblioteca institucional.',
      estado: 'Archivado',
      snapshot: { curso: updated.curso, tipoAdaptacion: updated.tipoAdaptacion },
    });
  };

  const archiveLibraryItem = (libId: string) => {
    const target = state.library.find((item) => item.id === libId);
    setState((prev) => ({
      ...prev,
      library: prev.library.map((item) => (item.id === libId ? { ...item, estado: 'Archivado' } : item)),
    }));
    if (auth.currentUser && target?.linkedId) {
      const matId = sanitizeId(target.linkedId);
      const col =
        target.tipo === 'Planificación'
          ? 'lessonPlans'
          : target.tipo === 'Evaluación'
          ? 'evaluations'
          : target.tipo === 'Plantilla'
          ? 'templates'
          : 'materials';
      const ref = doc(db, col, matId);
      void getDoc(ref).then((snap) => {
        if (snap.exists()) {
          return updateDoc(ref, {
            estado: 'Archivado',
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `${col}/${matId}`));
        }
        return undefined;
      });
    }
  };

  const openLibraryItem = (item: LibraryResource) => {
    if (item.tipo === 'Plantilla' || item.tipo === 'Documento curricular') {
      if (effectiveRole === 'docente') {
        navigate('planner-wizard');
      } else {
        navigate('coordination', { anchor: 'configuracion' });
      }
      return;
    }
    if (item.tipo === 'Planificación' && item.linkedId) {
      navigate('plan-editor', { planId: item.linkedId });
      return;
    }
    if ((item.tipo === 'Evaluación' || item.tipo === 'Rúbrica') && item.linkedId) {
      navigate('evaluation-viewer', { evalId: item.linkedId });
      return;
    }
    if (item.tipo === 'Material adaptado' && item.linkedId) {
      navigate('material-adapter', { adaptationId: item.linkedId });
      return;
    }
    navigate('plan-editor');
  };

  // --- Coordinator Review Comments + Workflow ---
  const applyReviewDecision = (
    reviewId: string,
    decision: 'aprobado' | 'devuelto' | 'comentario',
    comment?: string,
    flaggedSections?: SectionCorrectionFlag[]
  ) => {
    const review = state.pendingReviews.find(
      (r) => r.id === reviewId || r.linkedId === reviewId
    );
    const linkedId = review?.linkedId || reviewId.replace(/^rev-/, '');
    const reviewerName = state.user.name || 'Dr. Carlos Vega';
    const matchedPlan = state.plans.find((p) => p.id === linkedId);
    const matchedEval = state.evaluations.find((e) => e.id === linkedId);
    const matchedMat = state.adaptations.find((a) => a.id === linkedId);
    const currentStatus =
      matchedPlan?.estado || matchedEval?.estado || matchedMat?.estado || 'Pendiente de revisión';

    const existingFlags =
      matchedPlan?.seccionesPorCorregir ||
      matchedEval?.seccionesPorCorregir ||
      matchedMat?.seccionesPorCorregir ||
      [];

    const nextFlags: SectionCorrectionFlag[] =
      decision === 'aprobado'
        ? []
        : sanitizeSectionFlags(
            flaggedSections !== undefined ? flaggedSections : existingFlags,
            reviewerName,
            nowTimeLabel()
          );

    const nextStatus: ResourceStatus =
      decision === 'aprobado'
        ? 'Aprobado'
        : decision === 'devuelto'
        ? 'Devuelto para cambios'
        : currentStatus === 'En revisión'
        ? 'Pendiente de revisión'
        : currentStatus;

    const statusLabel =
      decision === 'aprobado'
        ? 'Aprobado hoy'
        : decision === 'devuelto'
        ? 'Devuelto para cambios'
        : 'Comentado en revisión';

    const trimmedComment =
      comment?.trim() ||
      (decision === 'aprobado'
        ? 'Material validado según criterios institucionales.'
        : decision === 'devuelto'
        ? nextFlags.length > 0
          ? `Revisar secciones marcadas (${nextFlags.map((f) => f.seccion).join(', ')}).`
          : 'Revisar criterios evaluables y observaciones de Coordinación.'
        : nextFlags.length > 0
        ? `Secciones marcadas para corregir: ${nextFlags.map((f) => f.seccion).join(', ')}.`
        : undefined);

    const targetCollection: ReviewComment['targetCollection'] = matchedPlan
      ? 'lessonPlans'
      : matchedEval
      ? 'evaluations'
      : 'materials';
    const targetOwnerUid =
      matchedPlan?.ownerUid ||
      matchedPlan?.authorUid ||
      matchedEval?.ownerUid ||
      matchedEval?.authorUid ||
      matchedMat?.ownerUid ||
      matchedMat?.authorUid ||
      review?.ownerUid ||
      state.user.uid;
    const targetOwnerName =
      matchedPlan?.autor || matchedEval?.autor || matchedMat?.autor || review?.autor || 'Docente';
    const targetTitle =
      matchedPlan?.titulo || matchedEval?.titulo || matchedMat?.titulo || review?.titulo || linkedId;
    const resourceType: TeacherNotification['resourceType'] = matchedPlan
      ? 'Planificación'
      : matchedEval
      ? 'Evaluación'
      : 'Material adaptado';
    const targetScreen: TeacherNotification['targetScreen'] = matchedPlan
      ? 'plan-editor'
      : matchedEval
      ? 'evaluation-viewer'
      : 'material-adapter';

    const newCommentObj: ReviewComment | null = trimmedComment
      ? {
          id: sanitizeId(`cmt-${Date.now()}`),
          institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
          authorUid: state.user.uid,
          autor: reviewerName,
          rol: effectiveRole === 'administrador' ? 'administrador' : 'coordinador',
          targetCollection,
          targetId: linkedId,
          targetOwnerUid,
          targetTitle,
          texto: trimmedComment,
          fecha: nowTimeLabel(),
          accion: decision,
          seccionesPorCorregir: nextFlags,
          estado: decision === 'aprobado' ? 'Resuelto' : 'Activo',
          createdAtLabel: nowTimeLabel(),
          updatedAtLabel: nowTimeLabel(),
          historialBasico: [
            { fecha: nowTimeLabel(), autor: reviewerName, accion: `Revisión (${decision})` },
          ],
        }
      : null;

    const historyActionLabel =
      decision === 'aprobado'
        ? 'Aprobado por Coordinación Académica'
        : decision === 'devuelto'
        ? `Devuelto para cambios${nextFlags.length > 0 ? ` (${nextFlags.length} secciones marcadas)` : ''}`
        : `Comentario y marcas actualizadas (${nextFlags.length} secciones)`;

    const newNotification: TeacherNotification | null =
      decision === 'aprobado' || decision === 'devuelto'
        ? buildTeacherNotification({
            id: sanitizeId(`notif-${Date.now()}`),
            institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
            recipientUid: targetOwnerUid,
            recipientName: targetOwnerName,
            actorUid: state.user.uid,
            actorName: reviewerName,
            resourceId: linkedId,
            resourceType,
            resourceTitle: targetTitle,
            targetScreen,
            decision,
            comment: trimmedComment,
            flaggedSectionsCount: nextFlags.length,
            createdAtLabel: nowTimeLabel(),
          })
        : null;

    setState((prev) => {
      const pendingReviews =
        decision === 'comentario'
          ? prev.pendingReviews.map((r) =>
              r.id === reviewId || r.linkedId === linkedId
                ? {
                    ...r,
                    estado: nextStatus,
                    reviewComment: trimmedComment || r.reviewComment,
                    seccionesPorCorregir: nextFlags,
                  }
                : r
            )
          : prev.pendingReviews.filter((r) => r.id !== reviewId && r.linkedId !== linkedId);

      const library = prev.library.map((l) =>
        l.id === review?.resourceId || l.linkedId === linkedId
          ? {
              ...l,
              estado: nextStatus,
              actualizado: statusLabel,
              reviewComment: trimmedComment || l.reviewComment,
              reviewedBy: reviewerName,
              seccionesPorCorregir: nextFlags,
              historialBasico: appendBasicHistory(l.historialBasico, reviewerName, historyActionLabel),
            }
          : l
      );

      const plans = prev.plans.map((p) =>
        p.id === linkedId
          ? {
              ...p,
              estado: nextStatus,
              actualizado: statusLabel,
              reviewComment: trimmedComment || p.reviewComment,
              reviewedBy: reviewerName,
              seccionesPorCorregir: nextFlags,
              comentariosRevision: newCommentObj
                ? [newCommentObj, ...(p.comentariosRevision || [])]
                : p.comentariosRevision,
              historialBasico: appendBasicHistory(p.historialBasico, reviewerName, historyActionLabel),
            }
          : p
      );

      const evaluations = prev.evaluations.map((e) =>
        e.id === linkedId
          ? {
              ...e,
              estado: nextStatus,
              actualizado: statusLabel,
              reviewComment: trimmedComment || e.reviewComment,
              reviewedBy: reviewerName,
              seccionesPorCorregir: nextFlags,
              comentariosRevision: newCommentObj
                ? [newCommentObj, ...(e.comentariosRevision || [])]
                : e.comentariosRevision,
              historialBasico: appendBasicHistory(e.historialBasico, reviewerName, historyActionLabel),
            }
          : e
      );

      const rubrics = prev.rubrics.map((r) =>
        r.evaluationId === linkedId
          ? {
              ...r,
              estado: nextStatus,
              updatedAtLabel: nowTimeLabel(),
              historialBasico: appendBasicHistory(r.historialBasico, reviewerName, historyActionLabel),
            }
          : r
      );

      const adaptations = prev.adaptations.map((a) =>
        a.id === linkedId
          ? {
              ...a,
              estado: nextStatus,
              actualizado: statusLabel,
              reviewComment: trimmedComment || a.reviewComment,
              reviewedBy: reviewerName,
              seccionesPorCorregir: nextFlags,
              comentariosRevision: newCommentObj
                ? [newCommentObj, ...(a.comentariosRevision || [])]
                : a.comentariosRevision,
              historialBasico: appendBasicHistory(a.historialBasico, reviewerName, historyActionLabel),
            }
          : a
      );

      const reviewComments = newCommentObj
        ? [newCommentObj, ...prev.reviewComments]
        : prev.reviewComments;

      const notifications = newNotification
        ? [newNotification, ...prev.notifications].slice(0, 60)
        : prev.notifications;

      return {
        ...prev,
        pendingReviews,
        library,
        plans,
        evaluations,
        rubrics,
        adaptations,
        reviewComments,
        notifications,
      };
    });

    if (newCommentObj) {
      void persistReviewComment(newCommentObj);
    }

    if (newNotification) {
      void persistTeacherNotification(newNotification);
    }

    if (auth.currentUser && linkedId) {
      const docId = sanitizeId(linkedId);
      const ref = doc(db, targetCollection, docId);
      void getDoc(ref).then((snap) => {
        if (snap.exists()) {
          const existingHist = (snap.data().historialBasico || []) as LessonPlan['historialBasico'];
          const patch: Record<string, unknown> = {
            estado: nextStatus,
            actualizadoLabel: statusLabel,
            reviewedBy: reviewerName,
            seccionesPorCorregir: nextFlags,
            historialBasico: appendBasicHistory(existingHist, reviewerName, historyActionLabel),
            updatedAt: serverTimestamp(),
          };
          if (trimmedComment) patch.reviewComment = trimmedComment.slice(0, 1000);
          return updateDoc(ref, patch).catch((err) =>
            handleFirestoreError(err, OperationType.UPDATE, `${targetCollection}/${docId}`)
          );
        }
        return undefined;
      });

      if (matchedEval?.rubricId) {
        const rubRef = doc(db, 'rubrics', sanitizeId(matchedEval.rubricId));
        void getDoc(rubRef).then((snap) => {
          if (snap.exists()) {
            const existingHist = (snap.data().historialBasico || []) as RubricEntity['historialBasico'];
            return updateDoc(rubRef, {
              estado: nextStatus,
              historialBasico: appendBasicHistory(existingHist, reviewerName, historyActionLabel),
              updatedAt: serverTimestamp(),
            }).catch((err) =>
              handleFirestoreError(err, OperationType.UPDATE, `rubrics/${matchedEval.rubricId}`)
            );
          }
          return undefined;
        });
      }
    }

    const entityType: VersionHistoryEntry['entityType'] =
      targetCollection === 'lessonPlans'
        ? 'planificacion'
        : targetCollection === 'evaluations'
        ? 'evaluacion'
        : 'material';
    recordVersionSnapshot({
      entityType,
      entityId: linkedId,
      entityTitle: targetTitle,
      targetOwnerUid,
      changeSummary: `${historyActionLabel}${trimmedComment ? `: ${trimmedComment}` : ''}`,
      estado: nextStatus,
      snapshot: {
        decision,
        reviewedBy: reviewerName,
        flaggedSections: nextFlags.map((f) => f.seccion),
      },
    });

    const actionText =
      decision === 'aprobado'
        ? `aprobó y publicó «${targetTitle}»${trimmedComment ? ` («${trimmedComment}»)` : ''}.`
        : decision === 'devuelto'
        ? `devolvió para cambios «${targetTitle}»${
            nextFlags.length > 0 ? ` [${nextFlags.length} secciones marcadas]` : ''
          }${trimmedComment ? `: «${trimmedComment}»` : '.'}`
        : `comentó en «${targetTitle}»: «${trimmedComment || 'Observación registrada'}».`;

    pushAuditLog(state.user.uid, reviewerName, actionText);
  };

  const approveReview = (reviewId: string, comment?: string) => {
    applyReviewDecision(reviewId, 'aprobado', comment, []);
  };

  const returnReview = (
    reviewId: string,
    comment: string,
    flaggedSections?: SectionCorrectionFlag[]
  ) => {
    applyReviewDecision(reviewId, 'devuelto', comment, flaggedSections);
  };

  const commentReview = (
    reviewId: string,
    comment: string,
    flaggedSections?: SectionCorrectionFlag[]
  ) => {
    applyReviewDecision(reviewId, 'comentario', comment, flaggedSections);
  };

  const visibleNotifications = state.notifications.filter(
    (n) =>
      n.recipientUid === state.user.uid ||
      (state.user.role === 'administrador' && n.recipientUid === 'user-elena')
  );

  const unreadNotificationsCount = visibleNotifications.filter((n) => !n.leida).length;

  const markNotificationRead = (notificationId: string) => {
    const readLabel = nowTimeLabel();
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notificationId ? { ...n, leida: true, readAtLabel: readLabel } : n
      ),
    }));
    void markTeacherNotificationReadInFirestore(notificationId, readLabel);
  };

  const markAllNotificationsRead = () => {
    const readLabel = nowTimeLabel();
    const toMark = visibleNotifications.filter((n) => !n.leida).map((n) => n.id);
    if (toMark.length === 0) return;
    const toMarkSet = new Set(toMark);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        toMarkSet.has(n.id) ? { ...n, leida: true, readAtLabel: readLabel } : n
      ),
    }));
    toMark.forEach((id) => {
      void markTeacherNotificationReadInFirestore(id, readLabel);
    });
  };

  const openNotification = (notification: TeacherNotification) => {
    if (!notification.leida) {
      markNotificationRead(notification.id);
    }
    const target = getNotificationTargetOpts(notification);
    navigate(target.screen, target.opts);
  };

  // --- Admin: Institution, Rules, Templates, Users, Courses, Subjects ---
  const updateInstitution = (patch: Partial<InstitutionEntry>) => {
    const current = activeInstitution;
    const nextHist = appendBasicHistory(
      current.historialBasico,
      state.user.name,
      'Datos institucionales actualizados'
    );
    const updated: InstitutionEntry = {
      ...current,
      ...patch,
      updatedAtLabel: nowTimeLabel(),
      historialBasico: nextHist,
    };

    setState((prev) => ({
      ...prev,
      institutions: prev.institutions.map((i) => (i.id === updated.id ? updated : i)),
    }));

    void persistInstitution(updated);
    recordVersionSnapshot({
      entityType: 'institucion',
      entityId: updated.id,
      entityTitle: updated.nombre,
      changeSummary: `Actualización institucional (${updated.anioAcademico}).`,
      estado: updated.estado,
      snapshot: { codigo: updated.codigo, ciudad: updated.ciudad },
    });
    pushAuditLog(state.user.uid, state.user.name, `actualizó la ficha institucional de «${updated.nombre}».`);
  };

  const toggleInstitutionalRule = (ruleId: string, activa: boolean) => {
    const target = state.institutionalRules.find((r) => r.id === ruleId);
    if (!target) return;
    const nextHist = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      `Regla ${activa ? 'activada' : 'desactivada'}`
    );
    const updatedRule: InstitutionalRuleEntry = {
      ...target,
      activa,
      estado: activa ? 'Activo' : 'Inactivo',
      updatedAtLabel: nowTimeLabel(),
      historialBasico: nextHist,
    };

    const configPatch: Partial<InstitutionalRulesConfig> = {};
    if (target.clave === 'competenciasLomloe') configPatch.competenciasLomloe = activa;
    if (target.clave === 'actividadesDua') configPatch.actividadesDua = activa;
    if (target.clave === 'rubricaSumativas') configPatch.rubricaSumativas = activa;

    const nextConfig = { ...state.rulesConfig, ...configPatch };
    setState((prev) => ({
      ...prev,
      institutionalRules: prev.institutionalRules.map((r) => (r.id === ruleId ? updatedRule : r)),
      rulesConfig: nextConfig,
    }));

    void persistInstitutionalRule(updatedRule);
    if (auth.currentUser && Object.keys(configPatch).length > 0) {
      void persistInstitutionalConfig(nextConfig, auth.currentUser.uid);
    }

    recordVersionSnapshot({
      entityType: 'regla',
      entityId: updatedRule.id,
      entityTitle: updatedRule.nombre,
      changeSummary: `Regla ${activa ? 'activada' : 'desactivada'}.`,
      estado: updatedRule.estado,
      snapshot: { clave: updatedRule.clave, activa },
    });
    pushAuditLog(
      state.user.uid,
      state.user.name,
      `${activa ? 'activó' : 'desactivó'} la regla institucional «${updatedRule.nombre}».`
    );
  };

  const createInstitutionalRule = (input: {
    nombre: string;
    descripcion: string;
    ambito: RuleScope;
    requiereRevision: boolean;
  }) => {
    const id = sanitizeId(`rule-${Date.now()}`);
    const clave = sanitizeId(
      input.nombre
        .toLowerCase()
        .replace(/\s+/g, '-')
        .slice(0, 36)
    );
    const hist = [
      {
        fecha: nowTimeLabel(),
        autor: state.user.name,
        accion: `Regla escrita creada (${input.ambito})`,
      },
    ];
    const newRule: InstitutionalRuleEntry = {
      id,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      clave,
      nombre: input.nombre.trim(),
      descripcion: input.descripcion.trim(),
      ambito: input.ambito,
      requiereRevision: input.requiereRevision,
      activa: true,
      estado: 'Activo',
      createdAtLabel: nowTimeLabel(),
      updatedAtLabel: nowTimeLabel(),
      historialBasico: hist,
    };

    setState((prev) => ({
      ...prev,
      institutionalRules: [newRule, ...prev.institutionalRules],
    }));

    void persistInstitutionalRule(newRule);
    recordVersionSnapshot({
      entityType: 'regla',
      entityId: newRule.id,
      entityTitle: newRule.nombre,
      changeSummary: `Regla escrita creada para ${input.ambito}.`,
      estado: 'Activo',
      snapshot: { ambito: input.ambito, requiereRevision: input.requiereRevision },
    });
    pushAuditLog(
      state.user.uid,
      state.user.name,
      `creó la regla institucional «${newRule.nombre}» (${input.ambito}).`
    );
  };

  const updateRulesConfig = (patch: Partial<InstitutionalRulesConfig>) => {
    const nextConfig = { ...state.rulesConfig, ...patch };
    setState((prev) => {
      const nextRules = prev.institutionalRules.map((r) => {
        if (r.clave === 'competenciasLomloe' && patch.competenciasLomloe !== undefined) {
          const updated = {
            ...r,
            activa: patch.competenciasLomloe,
            estado: (patch.competenciasLomloe ? 'Activo' : 'Inactivo') as InstitutionalRuleEntry['estado'],
            updatedAtLabel: nowTimeLabel(),
            historialBasico: appendBasicHistory(
              r.historialBasico,
              state.user.name,
              `Regla ${patch.competenciasLomloe ? 'activada' : 'desactivada'}`
            ),
          };
          void persistInstitutionalRule(updated);
          return updated;
        }
        if (r.clave === 'actividadesDua' && patch.actividadesDua !== undefined) {
          const updated = {
            ...r,
            activa: patch.actividadesDua,
            estado: (patch.actividadesDua ? 'Activo' : 'Inactivo') as InstitutionalRuleEntry['estado'],
            updatedAtLabel: nowTimeLabel(),
            historialBasico: appendBasicHistory(
              r.historialBasico,
              state.user.name,
              `Regla ${patch.actividadesDua ? 'activada' : 'desactivada'}`
            ),
          };
          void persistInstitutionalRule(updated);
          return updated;
        }
        if (r.clave === 'rubricaSumativas' && patch.rubricaSumativas !== undefined) {
          const updated = {
            ...r,
            activa: patch.rubricaSumativas,
            estado: (patch.rubricaSumativas ? 'Activo' : 'Inactivo') as InstitutionalRuleEntry['estado'],
            updatedAtLabel: nowTimeLabel(),
            historialBasico: appendBasicHistory(
              r.historialBasico,
              state.user.name,
              `Regla ${patch.rubricaSumativas ? 'activada' : 'desactivada'}`
            ),
          };
          void persistInstitutionalRule(updated);
          return updated;
        }
        return r;
      });
      return { ...prev, rulesConfig: nextConfig, institutionalRules: nextRules };
    });

    if (auth.currentUser) {
      void persistInstitutionalConfig(nextConfig, auth.currentUser.uid);
    }
    pushAuditLog(
      state.user.uid,
      state.user.name,
      'actualizó la configuración de campos obligatorios, formatos y reglas institucionales.'
    );
  };

  const createOfficialTemplate = (
    code: string,
    title: string,
    etapa = 'Toda la ESO',
    opts?: {
      tipoRecurso?: TemplateEntry['tipoRecurso'];
      formato?: string;
      camposObligatorios?: string[];
    }
  ) => {
    const tplId = sanitizeId(`tpl-${code}-${Date.now()}`);
    const nextConfig = { ...state.rulesConfig, plantillaActiva: code };
    const campos =
      opts?.camposObligatorios && opts.camposObligatorios.length > 0
        ? opts.camposObligatorios
        : ['Objetivos', 'Competencias LOMLOE', 'Actividades diferenciadas (DUA)', 'Criterios de logro'];
    const newTpl: TemplateEntry = {
      id: tplId,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      codigo: code,
      titulo: title,
      etapa,
      tipoRecurso: opts?.tipoRecurso || 'planificacion',
      formato: opts?.formato?.trim() || state.rulesConfig.formatoPlanificacion,
      camposObligatorios: campos,
      activa: true,
      estado: 'Aprobado',
      createdAtLabel: nowTimeLabel(),
      updatedAtLabel: nowTimeLabel(),
      historialBasico: [
        { fecha: nowTimeLabel(), autor: state.user.name, accion: `Plantilla oficial ${code} creada y activada` },
      ],
    };

    setState((prev) => ({
      ...prev,
      rulesConfig: nextConfig,
      templates: [newTpl, ...prev.templates],
      library: [
        {
          id: `lib-${tplId}`,
          institutionId: newTpl.institutionId,
          titulo: title,
          codigo: code,
          tipo: 'Plantilla',
          curso: etapa,
          asignatura: 'Todas',
          autor: state.user.name,
          ownerUid: state.user.uid,
          estado: 'Aprobado',
          createdAtLabel: newTpl.createdAtLabel,
          actualizado: 'Hoy',
          linkedId: tplId,
          historialBasico: newTpl.historialBasico,
        },
        ...prev.library,
      ],
    }));

    if (auth.currentUser) {
      void persistInstitutionalConfig(nextConfig, auth.currentUser.uid);
    }
    void persistTemplate(newTpl);
    recordVersionSnapshot({
      entityType: 'plantilla',
      entityId: newTpl.id,
      entityTitle: newTpl.titulo,
      changeSummary: `Plantilla oficial ${code} activada.`,
      estado: 'Aprobado',
      snapshot: { codigo: code, etapa, tipoRecurso: newTpl.tipoRecurso || 'general' },
    });
    pushAuditLog(state.user.uid, state.user.name, `creó la plantilla oficial ${code} («${title}»).`);
  };

  const toggleTemplateActive = (templateId: string, activa: boolean) => {
    const target = state.templates.find((t) => t.id === templateId);
    if (!target) return;
    const nextHist = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      activa ? 'Plantilla activada como vigente' : 'Plantilla archivada'
    );
    const updated: TemplateEntry = {
      ...target,
      activa,
      estado: activa ? 'Aprobado' : 'Archivado',
      updatedAtLabel: nowTimeLabel(),
      historialBasico: nextHist,
    };
    const nextConfig = activa ? { ...state.rulesConfig, plantillaActiva: target.codigo } : state.rulesConfig;

    setState((prev) => ({
      ...prev,
      templates: prev.templates.map((t) => (t.id === templateId ? updated : t)),
      rulesConfig: nextConfig,
    }));

    void persistTemplate(updated);
    if (activa && auth.currentUser) {
      void persistInstitutionalConfig(nextConfig, auth.currentUser.uid);
    }
    pushAuditLog(state.user.uid, state.user.name, `${activa ? 'activó' : 'archivó'} la plantilla ${target.codigo}.`);
  };

  const addTeacher = (nombre: string, asignaturasYCursos: string) => {
    addManagedUser(
      nombre,
      `${nombre.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@colegiosanmarcos.edu.es`,
      asignaturasYCursos,
      'docente'
    );
  };

  const addManagedUser = (
    displayName: string,
    email: string,
    departmentOrRole: string,
    role: UserRole
  ) => {
    const uid = sanitizeId(`usr-${Date.now()}`);
    const initials = getInitials(displayName);
    const hist = [{ fecha: nowTimeLabel(), autor: state.user.name, accion: `Alta con rol ${role}` }];
    const newUser: ManagedUserEntry = {
      id: uid,
      uid,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      displayName,
      initials,
      departmentOrRole,
      email,
      role,
      active: true,
      estado: 'Activo',
      createdAtLabel: nowTimeLabel(),
      updatedAtLabel: nowTimeLabel(),
      historialBasico: hist,
      generados: 0,
    };

    setState((prev) => ({
      ...prev,
      managedUsers: [newUser, ...prev.managedUsers],
      teachers: [
        ...prev.teachers,
        { id: uid, nombre: displayName, asignaturasYCursos: departmentOrRole, generados: 0 },
      ],
    }));

    if (auth.currentUser) {
      void setDoc(doc(db, 'userRoles', uid), {
        id: uid,
        uid,
        institutionId: newUser.institutionId,
        authorUid: auth.currentUser.uid,
        authorName: state.user.name.slice(0, 100),
        displayName: displayName.slice(0, 100),
        initials,
        departmentOrRole: departmentOrRole.slice(0, 100),
        role,
        active: true,
        estado: 'Activo',
        historialBasico: hist,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `userRoles/${uid}`));

      void setDoc(doc(db, 'users', uid, 'private', 'info'), {
        uid,
        email: email.slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `users/${uid}/private/info`));
    }

    pushAuditLog(
      state.user.uid,
      state.user.name,
      `incorporó a ${displayName} con rol ${role} (${departmentOrRole}).`
    );
  };

  const updateManagedUserRole = (uid: string, role: UserRole) => {
    const target = state.managedUsers.find((u) => u.uid === uid);
    const nextHist = appendBasicHistory(target?.historialBasico, state.user.name, `Cambio de rol a ${role}`);
    setState((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.uid === uid ? { ...u, role, updatedAtLabel: nowTimeLabel(), historialBasico: nextHist } : u
      ),
    }));

    if (auth.currentUser && target) {
      const ref = doc(db, 'userRoles', sanitizeId(uid));
      void getDoc(ref).then((snap) => {
        if (snap.exists()) {
          return updateDoc(ref, {
            role,
            historialBasico: nextHist,
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `userRoles/${uid}`));
        }
        return undefined;
      });
    }

    pushAuditLog(state.user.uid, state.user.name, `asignó el rol «${role}» a ${target?.displayName || uid}.`);
  };

  const toggleManagedUserActive = (uid: string, active: boolean) => {
    const target = state.managedUsers.find((u) => u.uid === uid);
    const nextEstado: ManagedUserEntry['estado'] = active ? 'Activo' : 'Suspendido';
    const nextHist = appendBasicHistory(
      target?.historialBasico,
      state.user.name,
      active ? 'Cuenta reactivada' : 'Cuenta suspendida'
    );

    setState((prev) => ({
      ...prev,
      managedUsers: prev.managedUsers.map((u) =>
        u.uid === uid
          ? { ...u, active, estado: nextEstado, updatedAtLabel: nowTimeLabel(), historialBasico: nextHist }
          : u
      ),
    }));

    if (auth.currentUser && target) {
      const ref = doc(db, 'userRoles', sanitizeId(uid));
      void getDoc(ref).then((snap) => {
        if (snap.exists()) {
          return updateDoc(ref, {
            active,
            estado: nextEstado,
            historialBasico: nextHist,
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `userRoles/${uid}`));
        }
        return undefined;
      });
    }

    pushAuditLog(
      state.user.uid,
      state.user.name,
      `${active ? 'reactivó' : 'suspendió'} la cuenta de ${target?.displayName || uid}.`
    );
  };

  const addCourse = (nombre: string, etapa: string, grupo: string) => {
    const id = sanitizeId(`curso-${nombre}-${Date.now()}`);
    const newCourse: CourseEntry = {
      id,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      nombre,
      etapa,
      grupo,
      active: true,
      estado: 'Activo',
      createdAtLabel: nowTimeLabel(),
      updatedAtLabel: nowTimeLabel(),
      historialBasico: [{ fecha: nowTimeLabel(), autor: state.user.name, accion: `Curso «${nombre}» creado` }],
    };
    setState((prev) => ({
      ...prev,
      courses: [newCourse, ...prev.courses],
    }));

    void persistCourse(newCourse);
    recordVersionSnapshot({
      entityType: 'curso',
      entityId: newCourse.id,
      entityTitle: newCourse.nombre,
      changeSummary: `Curso añadido (${etapa} · ${grupo}).`,
      estado: 'Activo',
      snapshot: { etapa, grupo },
    });
    pushAuditLog(state.user.uid, state.user.name, `creó el curso «${nombre}» (${grupo}).`);
  };

  const toggleCourseActive = (courseId: string, active: boolean) => {
    const target = state.courses.find((c) => c.id === courseId);
    if (!target) return;
    const updated: CourseEntry = {
      ...target,
      active,
      estado: active ? 'Activo' : 'Inactivo',
      updatedAtLabel: nowTimeLabel(),
      historialBasico: appendBasicHistory(
        target.historialBasico,
        state.user.name,
        active ? 'Curso habilitado' : 'Curso desactivado'
      ),
    };
    setState((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? updated : c)),
    }));

    void persistCourse(updated);
    pushAuditLog(
      state.user.uid,
      state.user.name,
      `${active ? 'habilitó' : 'desactivó'} el curso «${target.nombre}».`
    );
  };

  const addSubject = (codigo: string, nombre: string, departamento: string, etapa: string) => {
    const id = sanitizeId(`asig-${codigo}-${Date.now()}`);
    const newSubject: SubjectEntry = {
      id,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      authorUid: state.user.uid,
      authorName: state.user.name,
      codigo,
      nombre,
      departamento,
      etapa,
      active: true,
      estado: 'Activo',
      createdAtLabel: nowTimeLabel(),
      updatedAtLabel: nowTimeLabel(),
      historialBasico: [{ fecha: nowTimeLabel(), autor: state.user.name, accion: `Asignatura «${nombre}» creada` }],
    };
    setState((prev) => ({
      ...prev,
      subjects: [newSubject, ...prev.subjects],
    }));

    void persistSubject(newSubject);
    recordVersionSnapshot({
      entityType: 'asignatura',
      entityId: newSubject.id,
      entityTitle: newSubject.nombre,
      changeSummary: `Asignatura ${codigo} creada en ${departamento}.`,
      estado: 'Activo',
      snapshot: { codigo, departamento, etapa },
    });
    pushAuditLog(state.user.uid, state.user.name, `añadió la asignatura «${nombre}» (${codigo}).`);
  };

  const toggleSubjectActive = (subjectId: string, active: boolean) => {
    const target = state.subjects.find((s) => s.id === subjectId);
    if (!target) return;
    const updated: SubjectEntry = {
      ...target,
      active,
      estado: active ? 'Activo' : 'Inactivo',
      updatedAtLabel: nowTimeLabel(),
      historialBasico: appendBasicHistory(
        target.historialBasico,
        state.user.name,
        active ? 'Asignatura habilitada' : 'Asignatura desactivada'
      ),
    };
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === subjectId ? updated : s)),
    }));

    void persistSubject(updated);
    pushAuditLog(
      state.user.uid,
      state.user.name,
      `${active ? 'habilitó' : 'desactivó'} la asignatura «${target.nombre}».`
    );
  };

  const addCurricularDocument = (
    titulo: string,
    curso: string,
    opts?: { archivoNombre?: string; resumen?: string }
  ) => {
    const docId = sanitizeId(`doc-${Date.now()}`);
    const hist = [{ fecha: nowTimeLabel(), autor: state.user.name, accion: 'Documento de referencia publicado' }];
    const archivoNombre = opts?.archivoNombre?.trim() || 'documento_referencia.txt';
    const resumen = opts?.resumen?.trim().slice(0, 1200) || '';
    const refEntry: ReferenceDocumentEntry = {
      id: docId,
      institutionId: state.user.institutionId || DEFAULT_INSTITUTION_ID,
      titulo,
      curso,
      archivoNombre,
      resumen,
      autor: state.user.name,
      ownerUid: state.user.uid,
      estado: 'Aprobado',
      activo: true,
      createdAtLabel: nowTimeLabel(),
      actualizado: 'Hoy',
      historialBasico: hist,
    };

    setState((prev) => ({
      ...prev,
      referenceDocuments: [refEntry, ...prev.referenceDocuments],
      library: [
        {
          id: `lib-${docId}`,
          institutionId: refEntry.institutionId,
          titulo,
          tipo: 'Documento curricular',
          curso,
          asignatura: 'Todas',
          autor: prev.user.name,
          ownerUid: prev.user.uid,
          estado: 'Aprobado',
          createdAtLabel: nowTimeLabel(),
          actualizado: 'Hoy',
          linkedId: docId,
          historialBasico: hist,
        },
        ...prev.library,
      ],
    }));

    void persistMaterial({
      id: docId,
      institutionId: refEntry.institutionId,
      tipo: 'Documento curricular',
      titulo,
      curso,
      asignatura: 'Todas',
      authorUid: state.user.uid,
      authorName: state.user.name,
      ownerUid: state.user.uid,
      estado: 'Aprobado',
      actualizadoLabel: 'Hoy',
      details: { ambito: curso, archivoNombre, resumen, activo: true },
      historialBasico: hist,
      isNew: true,
    });
    recordVersionSnapshot({
      entityType: 'material',
      entityId: docId,
      entityTitle: titulo,
      changeSummary: `Documento de referencia publicado (${curso}).`,
      estado: 'Aprobado',
      snapshot: { curso, tipo: 'Documento curricular', archivoNombre },
    });
    pushAuditLog(state.user.uid, state.user.name, `cargó el documento de referencia «${titulo}» (${curso}).`);
  };

  const toggleCurricularDocumentActive = (docId: string, activo: boolean) => {
    const target = state.referenceDocuments.find((d) => d.id === docId);
    if (!target) return;
    const nextEstado: ResourceStatus = activo ? 'Aprobado' : 'Archivado';
    const nextHist = appendBasicHistory(
      target.historialBasico,
      state.user.name,
      activo ? 'Documento de referencia activado' : 'Documento de referencia desactivado'
    );
    const updated: ReferenceDocumentEntry = {
      ...target,
      activo,
      estado: nextEstado,
      actualizado: 'Ahora mismo',
      historialBasico: nextHist,
    };

    setState((prev) => ({
      ...prev,
      referenceDocuments: prev.referenceDocuments.map((d) => (d.id === docId ? updated : d)),
      library: prev.library.map((l) =>
        l.linkedId === docId
          ? { ...l, estado: nextEstado, actualizado: 'Ahora mismo', historialBasico: nextHist }
          : l
      ),
    }));

    void persistMaterial({
      id: updated.id,
      institutionId: updated.institutionId,
      tipo: 'Documento curricular',
      titulo: updated.titulo,
      curso: updated.curso,
      asignatura: 'Todas',
      authorUid: updated.ownerUid || state.user.uid,
      authorName: updated.autor,
      ownerUid: updated.ownerUid || state.user.uid,
      estado: nextEstado,
      actualizadoLabel: 'Ahora mismo',
      details: {
        ambito: updated.curso,
        archivoNombre: updated.archivoNombre,
        resumen: updated.resumen,
        activo,
      },
      historialBasico: nextHist,
    });

    pushAuditLog(
      state.user.uid,
      state.user.name,
      `${activo ? 'activó' : 'desactivó'} el documento de referencia «${updated.titulo}».`
    );
  };

  const activePlan = state.plans.find((p) => p.id === state.activePlanId) || state.plans[0];
  const activeEvaluation =
    state.evaluations.find((e) => e.id === state.activeEvaluationId) || state.evaluations[0];
  const activeAdaptation =
    state.adaptations.find((a) => a.id === state.activeAdaptationId) || state.adaptations[0];

  return (
    <AulaNexoContext.Provider
      value={{
        ...state,
        effectiveRole,
        activeInstitution,
        visibleNotifications,
        unreadNotificationsCount,
        navigate,
        loginWithGoogle,
        enterDemoRole,
        logout,
        setRolePreview,
        clearAuthError,
        activePlan,
        activeEvaluation,
        activeAdaptation,
        savePlan,
        addGeneratedPlan,
        submitPlanForReview,
        archivePlan,
        saveEvaluation,
        addGeneratedEvaluation,
        submitEvaluationForReview,
        archiveEvaluation,
        saveRubric,
        saveAdaptation,
        submitAdaptationForReview,
        archiveAdaptation,
        archiveLibraryItem,
        openLibraryItem,
        approveReview,
        returnReview,
        commentReview,
        markNotificationRead,
        markAllNotificationsRead,
        openNotification,
        updateInstitution,
        updateRulesConfig,
        toggleInstitutionalRule,
        createInstitutionalRule,
        createOfficialTemplate,
        toggleTemplateActive,
        addTeacher,
        addCurricularDocument,
        toggleCurricularDocumentActive,
        addManagedUser,
        updateManagedUserRole,
        toggleManagedUserActive,
        addCourse,
        toggleCourseActive,
        addSubject,
        toggleSubjectActive,
      }}
    >
      {children}
    </AulaNexoContext.Provider>
  );
};

export function useAulaNexo(): AulaNexoContextValue {
  const ctx = useContext(AulaNexoContext);
  if (!ctx) {
    throw new Error('useAulaNexo must be used inside AulaNexoProvider');
  }
  return ctx;
}
