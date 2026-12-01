import { ResourceStatus, ScreenId, UserRole } from '../types';

export interface NavItemConfig {
  id: string;
  label: string;
  mobileLabel: string;
  icon: string;
  screen: ScreenId;
  anchor?: string;
  section: 'primary' | 'secondary';
}

export const ROLE_LABELS: Record<UserRole, string> = {
  docente: 'Docente',
  coordinador: 'Coordinador',
  administrador: 'Administrador',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  docente: 'Crea y edita sus propios materiales didácticos, evaluaciones y adaptaciones.',
  coordinador:
    'Revisa, aprueba, devuelve y comenta materiales; configura reglas institucionales, campos obligatorios, formatos, plantillas y documentos de referencia.',
  administrador: 'Gestiona usuarios, cursos, plantillas oficiales y reglas institucionales.',
};

export function getDefaultScreenForRole(role: UserRole): { screen: ScreenId; anchor?: string } {
  if (role === 'coordinador') return { screen: 'coordination' };
  if (role === 'administrador') return { screen: 'coordination', anchor: 'usuarios' };
  return { screen: 'dashboard' };
}

export function getNavForRole(role: UserRole): NavItemConfig[] {
  if (role === 'coordinador') {
    return [
      {
        id: 'coord-reviews',
        label: 'Revisión académica',
        mobileLabel: 'Revisiones',
        icon: 'rate_review',
        screen: 'coordination',
        section: 'primary',
      },
      {
        id: 'coord-rules',
        label: 'Reglas institucionales',
        mobileLabel: 'Reglas',
        icon: 'tune',
        screen: 'coordination',
        anchor: 'configuracion',
        section: 'primary',
      },
      {
        id: 'coord-library',
        label: 'Biblioteca',
        mobileLabel: 'Biblioteca',
        icon: 'folder_shared',
        screen: 'library',
        section: 'primary',
      },
      {
        id: 'coord-dashboard',
        label: 'Panel general',
        mobileLabel: 'Inicio',
        icon: 'home',
        screen: 'dashboard',
        section: 'primary',
      },
      {
        id: 'coord-help',
        label: 'Estados y ayuda',
        mobileLabel: 'Ayuda',
        icon: 'help',
        screen: 'system-states',
        section: 'secondary',
      },
      {
        id: 'coord-privacy',
        label: 'Privacidad y cookies',
        mobileLabel: 'Privacidad',
        icon: 'shield_lock',
        screen: 'privacy',
        section: 'secondary',
      },
    ];
  }

  if (role === 'administrador') {
    return [
      {
        id: 'admin-overview',
        label: 'Panel institucional',
        mobileLabel: 'Panel',
        icon: 'admin_panel_settings',
        screen: 'coordination',
        section: 'primary',
      },
      {
        id: 'admin-users',
        label: 'Usuarios y roles',
        mobileLabel: 'Usuarios',
        icon: 'manage_accounts',
        screen: 'coordination',
        anchor: 'usuarios',
        section: 'primary',
      },
      {
        id: 'admin-courses',
        label: 'Gestión de cursos',
        mobileLabel: 'Cursos',
        icon: 'groups',
        screen: 'coordination',
        anchor: 'cursos-admin',
        section: 'primary',
      },
      {
        id: 'admin-config',
        label: 'Plantillas y reglas',
        mobileLabel: 'Reglas',
        icon: 'settings',
        screen: 'coordination',
        anchor: 'configuracion',
        section: 'primary',
      },
      {
        id: 'admin-library',
        label: 'Biblioteca',
        mobileLabel: 'Biblioteca',
        icon: 'folder_shared',
        screen: 'library',
        section: 'primary',
      },
      {
        id: 'admin-help',
        label: 'Estados y ayuda',
        mobileLabel: 'Ayuda',
        icon: 'help',
        screen: 'system-states',
        section: 'secondary',
      },
      {
        id: 'admin-privacy',
        label: 'Privacidad y cookies',
        mobileLabel: 'Privacidad',
        icon: 'shield_lock',
        screen: 'privacy',
        section: 'secondary',
      },
    ];
  }

  // Rol: docente
  return [
    {
      id: 'doc-home',
      label: 'Inicio',
      mobileLabel: 'Inicio',
      icon: 'home',
      screen: 'dashboard',
      section: 'primary',
    },
    {
      id: 'doc-plans',
      label: 'Planificaciones',
      mobileLabel: 'Planificar',
      icon: 'menu_book',
      screen: 'planner-wizard',
      section: 'primary',
    },
    {
      id: 'doc-evals',
      label: 'Evaluaciones',
      mobileLabel: 'Evaluar',
      icon: 'assignment',
      screen: 'evaluation-creator',
      section: 'primary',
    },
    {
      id: 'doc-adapt',
      label: 'Adaptar material',
      mobileLabel: 'Adaptar',
      icon: 'tune',
      screen: 'material-adapter',
      section: 'primary',
    },
    {
      id: 'doc-library',
      label: 'Biblioteca',
      mobileLabel: 'Biblioteca',
      icon: 'folder_shared',
      screen: 'library',
      section: 'primary',
    },
    {
      id: 'doc-courses',
      label: 'Mis cursos',
      mobileLabel: 'Cursos',
      icon: 'groups',
      screen: 'dashboard',
      anchor: 'cursos',
      section: 'primary',
    },
    {
      id: 'doc-help',
      label: 'Estados y ayuda',
      mobileLabel: 'Ayuda',
      icon: 'help',
      screen: 'system-states',
      section: 'secondary',
    },
    {
      id: 'doc-privacy',
      label: 'Privacidad y cookies',
      mobileLabel: 'Privacidad',
      icon: 'shield_lock',
      screen: 'privacy',
      section: 'secondary',
    },
  ];
}

export interface RouteAccessResult {
  allowed: boolean;
  requiredRoles: UserRole[];
  reason: string;
}

export function checkRouteAccess(
  role: UserRole,
  screen: ScreenId,
  anchor?: string | null
): RouteAccessResult {
  if (screen === 'login' || screen === 'system-states' || screen === 'privacy') {
    return { allowed: true, requiredRoles: ['docente', 'coordinador', 'administrador'], reason: '' };
  }

  if (screen === 'coordination') {
    if (anchor === 'configuracion') {
      if (role === 'coordinador' || role === 'administrador') {
        return { allowed: true, requiredRoles: ['coordinador', 'administrador'], reason: '' };
      }
      return {
        allowed: false,
        requiredRoles: ['coordinador', 'administrador'],
        reason:
          'La configuración de reglas institucionales, plantillas, campos obligatorios y documentos de referencia requiere permisos de Coordinador o Administrador.',
      };
    }

    const isAdminOnlyAnchor = anchor === 'usuarios' || anchor === 'cursos-admin';

    if (isAdminOnlyAnchor) {
      if (role === 'administrador') {
        return { allowed: true, requiredRoles: ['administrador'], reason: '' };
      }
      return {
        allowed: false,
        requiredRoles: ['administrador'],
        reason:
          'La gestión de usuarios y cursos está reservada exclusivamente para el rol de Administrador.',
      };
    }

    if (role === 'coordinador' || role === 'administrador') {
      return { allowed: true, requiredRoles: ['coordinador', 'administrador'], reason: '' };
    }
    return {
      allowed: false,
      requiredRoles: ['coordinador', 'administrador'],
      reason:
        'El panel de Coordinación y revisión académica requiere permisos de Coordinador o Administrador.',
    };
  }

  if (screen === 'planner-wizard' || screen === 'evaluation-creator') {
    if (role === 'docente') {
      return { allowed: true, requiredRoles: ['docente'], reason: '' };
    }
    return {
      allowed: false,
      requiredRoles: ['docente'],
      reason:
        'La creación guiada de nuevas planificaciones y evaluaciones corresponde al perfil Docente.',
    };
  }

  // dashboard, plan-editor, evaluation-viewer, material-adapter, library
  return {
    allowed: true,
    requiredRoles: ['docente', 'coordinador', 'administrador'],
    reason: '',
  };
}

export function canCreateMaterials(role: UserRole): boolean {
  return role === 'docente';
}

export function canEditOwnMaterial(
  role: UserRole,
  currentUid: string,
  currentName: string,
  ownerUid?: string,
  autor?: string,
  estado?: ResourceStatus
): boolean {
  if (role !== 'docente') return false;
  if (estado === 'Archivado' || estado === 'Aprobado') return false;
  if (ownerUid) return ownerUid === currentUid;
  return !autor || autor === currentName;
}

export function canReviewMaterials(role: UserRole): boolean {
  return role === 'coordinador';
}

export function canManageInstitution(role: UserRole): boolean {
  return role === 'administrador';
}

export function canConfigureInstitutionalRules(role: UserRole): boolean {
  return role === 'coordinador' || role === 'administrador';
}

export function getHashForRoute(screen: ScreenId, anchor?: string | null): string {
  if (screen === 'login') return '#/login';
  if (screen === 'dashboard') return anchor === 'cursos' ? '#/mis-cursos' : '#/inicio';
  if (screen === 'planner-wizard') return '#/planificaciones';
  if (screen === 'plan-editor') return '#/planificaciones/editor';
  if (screen === 'evaluation-creator') return '#/evaluaciones';
  if (screen === 'evaluation-viewer') return '#/evaluaciones/editor';
  if (screen === 'material-adapter') return '#/adaptar';
  if (screen === 'library') return '#/biblioteca';
  if (screen === 'system-states') return '#/estados';
  if (screen === 'privacy') {
    return anchor === 'politica-cookies' ? '#/cookies' : '#/privacidad';
  }
  if (screen === 'coordination') {
    if (anchor === 'configuracion') return '#/administracion/configuracion';
    if (anchor === 'usuarios') return '#/administracion/usuarios';
    if (anchor === 'cursos-admin') return '#/administracion/cursos';
    return '#/coordinacion';
  }
  return '#/inicio';
}

export function parseHashRoute(hash: string): { screen: ScreenId; anchor?: string } | null {
  const clean = hash.replace(/^#/, '');
  if (!clean) return null;
  switch (clean) {
    case '/login':
      return { screen: 'login' };
    case '/inicio':
      return { screen: 'dashboard' };
    case '/mis-cursos':
      return { screen: 'dashboard', anchor: 'cursos' };
    case '/planificaciones':
      return { screen: 'planner-wizard' };
    case '/planificaciones/editor':
      return { screen: 'plan-editor' };
    case '/evaluaciones':
      return { screen: 'evaluation-creator' };
    case '/evaluaciones/editor':
      return { screen: 'evaluation-viewer' };
    case '/adaptar':
      return { screen: 'material-adapter' };
    case '/biblioteca':
      return { screen: 'library' };
    case '/coordinacion':
      return { screen: 'coordination' };
    case '/administracion/usuarios':
      return { screen: 'coordination', anchor: 'usuarios' };
    case '/administracion/cursos':
      return { screen: 'coordination', anchor: 'cursos-admin' };
    case '/administracion/configuracion':
      return { screen: 'coordination', anchor: 'configuracion' };
    case '/estados':
      return { screen: 'system-states' };
    case '/privacidad':
      return { screen: 'privacy' };
    case '/cookies':
      return { screen: 'privacy', anchor: 'politica-cookies' };
    default:
      return null;
  }
}
