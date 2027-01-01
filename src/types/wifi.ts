export type WifiControllerType = 'webhook' | 'mikrotik' | 'unifi' | 'omada';

export type WifiSessionStatus = 'pending' | 'active' | 'expired' | 'revoked';

export interface WifiConfig {
  enabled: boolean;
  autoGrantOnOrder: boolean;
  ssid: string;
  defaultDurationMinutes: number;
  maxDevicesPerOrder: number;
  controllerType: WifiControllerType;
  authorizeUrl: string;
  disconnectUrl: string;
  hasApiSecret: boolean;
  apiSecretMasked: string;
  welcomeMessage: string;
  updatedAt: string | null;
}

export interface WifiSession {
  id: string;
  tenantId: number;
  branchId: number | null;
  orderId: number | null;
  orderNumber: string | null;
  tableId: number | null;
  tableNumber: string | null;
  tableZone: string | null;
  customerName: string;
  customerPhone: string;
  token: string;
  ssid: string;
  durationMinutes: number;
  maxDevices: number;
  status: WifiSessionStatus;
  clientIp: string;
  clientUserAgent: string;
  clientDeviceLabel: string;
  grantedBy: string;
  routerSynced: boolean;
  routerSyncNote: string;
  connectedAt: string | null;
  expiresAt: string;
  disconnectedAt: string | null;
  createdAt: string;
  remainingSeconds: number;
}

export interface WifiDashboardStats {
  activeCount: number;
  pendingCount: number;
  grantedTodayCount: number;
  autoDisconnectedCount: number;
  routerConfigured: boolean;
}

export interface WifiDashboardResponse {
  config: WifiConfig;
  stats: WifiDashboardStats;
  sessions: WifiSession[];
}

export interface PublicWifiPortalInfo {
  token: string;
  restaurantName: string;
  restaurantLogoUrl: string;
  ssid: string;
  customerName: string;
  orderNumber: string | null;
  tableLabel: string | null;
  durationMinutes: number;
  maxDevices: number;
  status: WifiSessionStatus;
  welcomeMessage: string;
  connectedAt: string | null;
  expiresAt: string;
  disconnectedAt: string | null;
  remainingSeconds: number;
  routerConfigured: boolean;
  routerSyncNote: string;
}
