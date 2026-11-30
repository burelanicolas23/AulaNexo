// Security verification test specification for AulaNexo 12-entity Firestore rules.
// Designed for @firebase/rules-unit-testing (all 12 adversarial payloads must yield PERMISSION_DENIED).

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified bootstrap admin email spoof on institution',
    collectionPath: 'institutions/inst-san-marcos',
    operation: 'create',
    auth: { uid: 'spoof-1', email: 'burelanicolas23@gmail.com', email_verified: false },
    payload: { id: 'inst-san-marcos', institutionId: 'inst-san-marcos', nombre: 'Fake' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Teacher self-escalation to administrador in userRoles',
    collectionPath: 'userRoles/teacher-1',
    operation: 'create',
    auth: { uid: 'teacher-1', email: 't1@colegiosanmarcos.edu.es', email_verified: true },
    payload: { id: 'teacher-1', uid: 'teacher-1', role: 'administrador', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Coordinator creating an institution',
    collectionPath: 'institutions/inst-fake',
    operation: 'create',
    auth: { uid: 'coord-1', email: 'c@colegiosanmarcos.edu.es', email_verified: true },
    payload: { id: 'inst-fake', institutionId: 'inst-fake', nombre: 'Inst Fake' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Teacher creating a subject',
    collectionPath: 'subjects/asig-fake',
    operation: 'create',
    auth: { uid: 'teacher-1', email: 't1@colegiosanmarcos.edu.es', email_verified: true },
    payload: { id: 'asig-fake', nombre: 'Fake Subject', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Teacher self-approving lessonPlan',
    collectionPath: 'lessonPlans/plan-self',
    operation: 'create',
    auth: { uid: 'teacher-1', email: 't1@colegiosanmarcos.edu.es', email_verified: true },
    payload: { id: 'plan-self', ownerUid: 'teacher-1', estado: 'Aprobado' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-owner rubric overwrite by another teacher',
    collectionPath: 'rubrics/rub-owner-a',
    operation: 'update',
    auth: { uid: 'teacher-2', email: 't2@colegiosanmarcos.edu.es', email_verified: true },
    payload: { titulo: 'Hijacked rubric' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Ghost field student PII injection on material',
    collectionPath: 'materials/mat-ghost',
    operation: 'create',
    auth: { uid: 'teacher-1', email: 't1@colegiosanmarcos.edu.es', email_verified: true },
    payload: { id: 'mat-ghost', ownerUid: 'teacher-1', studentName: 'Juan Pérez', studentDni: '00000000A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Unbounded historialBasico flooding (>15 entries)',
    collectionPath: 'templates/tpl-overflow',
    operation: 'create',
    auth: { uid: 'admin-1', email: 'burelanicolas23@gmail.com', email_verified: true },
    payload: {
      id: 'tpl-overflow',
      historialBasico: Array.from({ length: 20 }, (_, i) => ({
        fecha: 'Hoy',
        autor: 'Spam',
        accion: `Flood ${i}`,
      })),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Teacher forging coordinator reviewComment',
    collectionPath: 'reviewComments/cmt-forged',
    operation: 'create',
    auth: { uid: 'teacher-1', email: 't1@colegiosanmarcos.edu.es', email_verified: true },
    payload: { id: 'cmt-forged', authorUid: 'teacher-1', authorRole: 'coordinador', accion: 'aprobado' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Tampering with immutable versionHistory entry',
    collectionPath: 'versionHistory/ver-1',
    operation: 'update',
    auth: { uid: 'admin-1', email: 'burelanicolas23@gmail.com', email_verified: true },
    payload: { changeSummary: 'Rewritten history' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Cross-user staff PII read',
    collectionPath: 'users/teacher-1/private/info',
    operation: 'get',
    auth: { uid: 'teacher-2', email: 't2@colegiosanmarcos.edu.es', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthenticated list on lessonPlans',
    collectionPath: 'lessonPlans',
    operation: 'list',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
];
