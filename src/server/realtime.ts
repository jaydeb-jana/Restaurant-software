import type { Server as SocketIOServer } from 'socket.io';

let ioInstance: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer) {
  ioInstance = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

export function emitTenantEvent(tenantId: number, event: string, payload: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`tenant:${tenantId}`).emit(event, {
    tenantId,
    timestamp: new Date().toISOString(),
    data: payload,
  });
}

export function emitOrderRoomEvent(orderNumber: string, event: string, payload: unknown) {
  if (!ioInstance) return;
  ioInstance.to(`order:${orderNumber}`).emit(event, {
    orderNumber,
    timestamp: new Date().toISOString(),
    data: payload,
  });
}

export function emitGlobalEvent(event: string, payload: unknown) {
  if (!ioInstance) return;
  ioInstance.emit(event, {
    timestamp: new Date().toISOString(),
    data: payload,
  });
}

