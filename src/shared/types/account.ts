export type AccountStatus =
  | 'ready'
  | 'window_open'
  | 'invalid'
  | 'deleting'
  | 'error';

export type KeepAliveRefreshStatus = 'idle' | 'running' | 'success' | 'error';
export type CookieUpdateSource = 'page_auto' | 'keep_alive' | 'cookie_import' | 'unknown';

export interface KeepAliveCandidate {
  id: string;
  url: string;
  method: string;
  resourceType: string;
  hits: number;
  statusCode?: number;
  lastSeenAt: string;
  sameOrigin: boolean;
  selectable: boolean;
}

export interface KeepAliveConfig {
  enabled: boolean;
  intervalMinutes: number;
  selectedCandidateId?: string;
  selectedUrl?: string;
  lastSameOriginPageUrl?: string;
  candidates: KeepAliveCandidate[];
  lastRefreshedAt?: string;
  lastRefreshStatus: KeepAliveRefreshStatus;
  lastRefreshMessage?: string;
}

export interface CookieAuditEntry {
  key: string;
  name: string;
  domain: string;
  path: string;
  lastUpdatedAt: string;
  lastUpdateSource: CookieUpdateSource;
}

export interface Account {
  id: string;
  name: string;
  group: string;
  url: string;
  partition: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  status: AccountStatus;
  keepAlive?: KeepAliveConfig;
  cookieAudit?: Record<string, CookieAuditEntry>;
}

export interface AccountInput {
  name: string;
  group: string;
  url: string;
}

export interface AppConfig {
  version: string;
  accounts: Account[];
}

export interface WindowRegistryItem {
  accountId: string;
  browserWindowId: number;
  openedAt: string;
}
