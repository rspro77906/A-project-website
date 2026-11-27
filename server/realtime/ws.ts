import type { Server as HttpServer } from 'http';
import type { Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyAdminToken, verifyCustomerToken } from '../crypto.ts';

interface ClientMeta {
  userId: string;
  isAdmin: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private clients = new Map<WebSocket, ClientMeta>();
  private sseClients = new Map<Response, ClientMeta>();

  attach(server: HttpServer): void {
    if (this.wss) return;
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req, socket, head) => {
      try {
        const url = new URL(req.url || '/', 'http://localhost');
        if (url.pathname !== '/ws' || req.headers['sec-websocket-protocol'] === 'vite-hmr') {
          return;
        }
        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          this.wss!.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });

    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const token = url.searchParams.get('token') || '';
      const mode = url.searchParams.get('mode') || 'customer';

      let meta: ClientMeta | null = null;
      if (mode === 'admin') {
        const adm = verifyAdminToken(token);
        if (adm && adm.two_fa_verified) {
          meta = { userId: adm.sub, isAdmin: true };
        }
      } else {
        const cust = verifyCustomerToken(token);
        if (cust) {
          meta = { userId: cust.sub, isAdmin: false };
        }
      }

      if (!meta) {
        // Allow anonymous public subscription strictly for flash_sale:stock_updated
        meta = { userId: 'guest', isAdmin: false };
      }

      this.clients.set(ws, meta);
      ws.send(JSON.stringify({ event: 'connected', payload: { isAdmin: meta.isAdmin } }));

      ws.on('close', () => {
        this.clients.delete(ws);
      });
    });
  }

  registerSse(res: Response, meta: ClientMeta): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    this.sseClients.set(res, meta);
    res.write(`data: ${JSON.stringify({ event: 'connected', payload: { isAdmin: meta.isAdmin } })}\n\n`);
    res.on('close', () => {
      this.sseClients.delete(res);
    });
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    const packet = JSON.stringify({ event, payload });
    for (const [ws, meta] of this.clients.entries()) {
      if (meta.userId === userId && ws.readyState === WebSocket.OPEN) {
        ws.send(packet);
      }
    }
    for (const [res, meta] of this.sseClients.entries()) {
      if (meta.userId === userId) {
        res.write(`data: ${packet}\n\n`);
      }
    }
  }

  emitToAdmins(event: string, payload: unknown): void {
    const packet = JSON.stringify({ event, payload });
    for (const [ws, meta] of this.clients.entries()) {
      if (meta.isAdmin && ws.readyState === WebSocket.OPEN) {
        ws.send(packet);
      }
    }
    for (const [res, meta] of this.sseClients.entries()) {
      if (meta.isAdmin) {
        res.write(`data: ${packet}\n\n`);
      }
    }
  }

  broadcastPublic(event: string, payload: unknown): void {
    const packet = JSON.stringify({ event, payload });
    for (const [ws] of this.clients.entries()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(packet);
      }
    }
    for (const [res] of this.sseClients.entries()) {
      res.write(`data: ${packet}\n\n`);
    }
  }
}

export const realtime = new RealtimeHub();
