import type { UiLanguage } from "./i18n.js";

/** Shapes shared by the API and the web client. */

export interface MeResponse {
  user: {
    id: string;
    email: string;
    displayName: string;
    authMethod: "local" | "entra";
    /** Language of the user interface, chosen on the profile page. */
    language: UiLanguage;
  };
  permissions: string[];
  isAdmin: boolean;
  organizationName: string;
}

export interface ProvidersResponse {
  needsSetup: boolean;
  local: boolean;
  entra: boolean;
  organizationName: string;
}

export interface SetupStatusResponse {
  needsSetup: boolean;
  tokenRequired: boolean;
}

export interface AuthSettingsResponse {
  publicUrl: string;
  organizationName: string;
  localLoginEnabled: boolean;
  entra: {
    enabled: boolean;
    tenantId: string;
    clientId: string;
    clientSecretSet: boolean;
    allowedDomains: string[];
  };
  redirectUri: string;
}

export interface RoleDto {
  id: string;
  name: string;
  description: string;
  builtInKey: string | null;
  permissions: string[];
  userCount: number;
}

export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
  hasPassword: boolean;
  linkedToEntra: boolean;
  lastLoginAt: string | null;
  roleIds: string[];
}

export interface AuditEntryDto {
  id: number;
  at: string;
  actor: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  details: unknown;
  ip: string | null;
}

export interface ApiError {
  error: string;
  message: string;
}
