# AulaNexo Security Specification (12-Entity Persistence Model)

## 1. Data Invariants
1. **Common Audit & Metadata Invariant**: Every persisted entity across all 12 domain collections (`institutions`, `userRoles`, `courses`, `subjects`, `lessonPlans`, `evaluations`, `rubrics`, `materials`, `institutionalRules`, `templates`, `reviewComments`, `versionHistory`) must enforce `id`, `institutionId`, `authorUid`, `authorName`, `createdAt == request.time`, `updatedAt == request.time`, `estado`, and a bounded `historialBasico` list (1..15 entries).
2. **Zero Student PII Invariant**: No collection stores student personal data (student names, student emails, national IDs, addresses, or individual student medical diagnostics). Group counts are strictly aggregate strings (`Grupo A · 26 alumnos`) and pedagogical adaptations describe instructional levels only.
3. **Staff PII Isolation**: Staff emails are isolated in `/users/{userId}/private/info`, readable strictly by the account owner or an administrator.
4. **Immutable Auth & Timestamp Invariants**: `createdAt`, `authorUid`, `ownerUid`, and `id` cannot be reassigned on updates, and `updatedAt` must always equal `request.time`.
5. **Role Escalation Prevention**: Only verified administrators (`burelanicolas23@gmail.com` or active `administrador` in `/userRoles`) may assign roles, manage `institutions`, `courses`, `subjects`, `institutionalRules`, or `templates`.
6. **Workflow & Ownership Invariant**: Teachers (`docente`) may only create and edit their own `lessonPlans`, `evaluations`, `rubrics`, and `materials` while in `Borrador`, `En revisión`, or `Pendiente de revisión`, and cannot self-approve (`Aprobado`). Only `coordinador` (or `administrador`) may post `reviewComments` and transition materials to `Aprobado` or return them to `Borrador`.
7. **Immutable History**: `versionHistory` and `auditLogs` are append-only (`allow update, delete: if false`).
8. **Query Enforcer Compliance**: Every `allow list` rule evaluates `resource.data` directly without `get()` or `exists()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Bootstrap Admin Spoof**: `email == 'burelanicolas23@gmail.com'` with `email_verified: false` attempting admin write on `/institutions/inst-san-marcos`.
2. **Teacher Self-Escalation**: `docente` creating `/userRoles/{uid}` with `role: 'administrador'`.
3. **Unauthorized Institution Create**: `docente` or `coordinador` attempting to create `/institutions/inst-fake`.
4. **Unauthorized Subject / Course Mutation**: `docente` attempting to create or deactivate `/subjects/asig-fake` or `/courses/curso-fake`.
5. **Lesson Plan Self-Approval**: `docente` creating or updating `/lessonPlans/plan-1` with `estado: 'Aprobado'`.
6. **Cross-Owner Evaluation Tampering**: `docente` B attempting to update `docente` A's `/evaluations/eval-1` or `/rubrics/rub-1`.
7. **Ghost Field / Shadow Update**: Authenticated user injecting `isVerified: true` or `studentDni: "12345678A"` into `/materials/mat-1`.
8. **Unbounded Array / History Flooding**: Payload with `historialBasico` containing 25 items (> 15 max limit) or malformed non-map entries.
9. **Unauthorized Review Comment Spoofing**: `docente` attempting to create `/reviewComments/cmt-1` with `authorRole: 'coordinador'` or `accion: 'aprobado'`.
10. **Immutable Version History Rewrite**: Authenticated user attempting `update` or `delete` on `/versionHistory/ver-1`.
11. **Cross-User Staff PII Access**: Non-admin user attempting `get` on `/users/otherUid/private/info`.
12. **Blanket Unscoped List Scrape**: Unauthenticated or unverified request attempting `list` on `/lessonPlans` or `/userRoles`.
