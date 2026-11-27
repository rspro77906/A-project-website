import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
import path from 'path';
import { Pool, type PoolClient } from 'pg';
import zlib from 'zlib';
import { config } from '../config.ts';
import { decryptSecret } from '../crypto.ts';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

class DbManager implements DbExecutor {
  private pgPool: Pool | null = null;
  private pglite: PGlite | null = null;
  private activeMode: 'postgres' | 'pglite' = 'pglite';
  private activeUrl: string = '';
  private initPromise: Promise<void> | null = null;
  private monitorTimer: NodeJS.Timeout | null = null;
  private checkpointTimer: NodeJS.Timeout | null = null;
  private flushPromise: Promise<void> | null = null;
  private isClosing = false;
  private needsSnapshotRestore = false;
  private consecutivePrimaryFailures = 0;

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this._initialize();
    return this.initPromise;
  }

  private cleanupOldCorruptDirs(baseDataDir: string): void {
    try {
      const parentDir = path.dirname(baseDataDir);
      const prefix = `${path.basename(baseDataDir)}.corrupt.`;
      for (const entry of fs.readdirSync(parentDir)) {
        if (entry.startsWith(prefix)) {
          fs.rmSync(path.join(parentDir, entry), { recursive: true, force: true });
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  private async _initialize(): Promise<void> {
    if (config.databaseUrl) {
      try {
        await this.connectExternalPg(config.databaseUrl);
        return;
      } catch (err) {
        console.warn('[DB] External DATABASE_URL failed, falling back to local PGlite:', (err as Error).message);
      }
    }

    const dataDir = path.resolve(process.cwd(), 'data', 'pgdata');
    fs.mkdirSync(dataDir, { recursive: true });
    this.cleanupOldCorruptDirs(dataDir);

    try {
      this.pglite = new PGlite(dataDir);
      await this.pglite.waitReady;
    } catch {
      console.log('[DB] Recovering local PostgreSQL engine from latest snapshot...');
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.mkdirSync(dataDir, { recursive: true });
      this.pglite = new PGlite(dataDir);
      await this.pglite.waitReady;
      this.needsSnapshotRestore = true;
    }
    this.activeMode = 'pglite';
    this.activeUrl = 'local://pglite';
    console.log('[DB] Connected to persistent local PostgreSQL 16 engine (PGlite)');
  }

  async resetLocalPglite(): Promise<void> {
    if (this.activeMode !== 'pglite') return;
    if (this.pglite) {
      await this.pglite.close().catch(() => {});
      this.pglite = null;
    }
    const dataDir = path.resolve(process.cwd(), 'data', 'pgdata');
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.mkdirSync(dataDir, { recursive: true });
    this.pglite = new PGlite(dataDir);
    await this.pglite.waitReady;
    this.needsSnapshotRestore = true;
  }

  private getSnapshotPath(): string {
    return path.resolve(process.cwd(), 'data', 'pgdata-snapshot.json');
  }

  private scheduleCheckpointAndSnapshot(): void {
    if (this.isClosing || this.activeMode !== 'pglite' || !this.pglite) return;
    if (this.checkpointTimer) clearTimeout(this.checkpointTimer);
    this.checkpointTimer = setTimeout(() => {
      this.flushLocalState().catch(() => {});
    }, 300);
  }

  async flushLocalState(): Promise<void> {
    if (this.isClosing || this.activeMode !== 'pglite' || !this.pglite) return;
    if (this.flushPromise) return this.flushPromise;

    this.flushPromise = (async () => {
      try {
        if (!this.pglite || this.isClosing) return;
        await this.pglite.exec('CHECKPOINT;');
        const tables = [
          'site_settings', 'admin_roles', 'users', 'addresses', 'security_blocks',
          'categories', 'brands', 'category_attributes', 'products', 'product_variants', 'storage_providers', 'product_images',
          'flash_sales', 'flash_sale_items', 'vouchers', 'cart_items', 'wishlists',
          'orders', 'order_items', 'payment_transactions', 'courier_bookings', 'order_status_history', 'returns_refunds',
          'reviews', 'product_questions', 'chat_conversations', 'chat_messages', 'notifications',
          'push_subscriptions', 'broadcast_campaigns', 'email_providers', 'email_templates', 'otp_codes',
          'cms_banners', 'cms_popups', 'popup_leads', 'cms_pages', 'delivery_zones', 'db_nodes', 'audit_logs',
        ];
        const dump: Record<string, unknown[]> = {};
        for (const tbl of tables) {
          if (this.isClosing || !this.pglite) return;
          try {
            const res = await this.pglite.query(`SELECT * FROM ${tbl}`);
            if (res.rows.length > 0) dump[tbl] = res.rows;
          } catch {
            // Table may not exist yet during early boot
          }
        }
        const snapPath = this.getSnapshotPath();
        const tmpPath = `${snapPath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify({ savedAt: new Date().toISOString(), tables: dump }));
        fs.renameSync(tmpPath, snapPath);
      } catch {
        // Ignore transient flush failures
      } finally {
        this.flushPromise = null;
      }
    })();

    return this.flushPromise;
  }

  async restoreLocalSnapshotIfNeeded(): Promise<boolean> {
    if (!this.needsSnapshotRestore || this.activeMode !== 'pglite') return false;
    this.needsSnapshotRestore = false;
    const snapPath = this.getSnapshotPath();
    if (!fs.existsSync(snapPath)) return false;
    try {
      const raw = fs.readFileSync(snapPath, 'utf8');
      const parsed = JSON.parse(raw) as { tables?: Record<string, Record<string, unknown>[]> };
      if (!parsed.tables) return false;
      const orderedTables = [
        'site_settings', 'admin_roles', 'users', 'addresses', 'security_blocks',
        'categories', 'brands', 'category_attributes', 'products', 'product_variants', 'storage_providers', 'product_images',
        'flash_sales', 'flash_sale_items', 'vouchers', 'cart_items', 'wishlists',
        'orders', 'order_items', 'payment_transactions', 'courier_bookings', 'order_status_history', 'returns_refunds',
        'reviews', 'product_questions', 'chat_conversations', 'chat_messages', 'notifications',
        'push_subscriptions', 'broadcast_campaigns', 'email_providers', 'email_templates', 'otp_codes',
        'cms_banners', 'cms_popups', 'popup_leads', 'cms_pages', 'delivery_zones', 'db_nodes', 'audit_logs',
      ];
      let restored = 0;
      await this.withTransaction(async (tx) => {
        for (const tbl of orderedTables) {
          const rows = parsed.tables?.[tbl];
          if (!Array.isArray(rows) || rows.length === 0) continue;
          for (const row of rows) {
            const cols = Object.keys(row).filter((c) => /^[a-z_][a-z0-9_]*$/.test(c));
            if (cols.length === 0) continue;
            const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
            const values = cols.map((c) => {
              const v = row[c];
              if (v instanceof Date) return v.toISOString();
              if (v !== null && typeof v === 'object') return JSON.stringify(v);
              return v;
            });
            await tx.query(
              `INSERT INTO ${tbl} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
              values
            );
            restored++;
          }
        }
      });
      await this.pglite?.exec('CHECKPOINT;');
      console.log(`[DB] Restored ${restored} rows cleanly from local snapshot after WAL recovery`);
      return restored > 0;
    } catch (err) {
      console.error('[DB] Failed to restore local snapshot:', (err as Error).message);
      return false;
    }
  }

  async close(): Promise<void> {
    this.isClosing = true;
    if (this.checkpointTimer) {
      clearTimeout(this.checkpointTimer);
      this.checkpointTimer = null;
    }
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
    if (this.flushPromise) {
      await Promise.race([
        this.flushPromise,
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]).catch(() => {});
    }
    if (this.activeMode === 'pglite' && this.pglite) {
      const pg = this.pglite;
      this.pglite = null;
      this.initPromise = null;
      await pg.close().catch(() => {});
    }
    if (this.pgPool) {
      const pool = this.pgPool;
      this.pgPool = null;
      await pool.end().catch(() => {});
    }
  }

  async connectExternalPg(connectionUrl: string): Promise<{ version: string; latencyMs: number }> {
    const start = Date.now();
    const pool = new Pool({
      connectionString: connectionUrl,
      max: 15,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
      ssl: connectionUrl.includes('localhost') || connectionUrl.includes('127.0.0.1')
        ? undefined
        : { rejectUnauthorized: false },
    });
    const res = await pool.query('SELECT version()');
    const latencyMs = Date.now() - start;
    if (this.pgPool) {
      await this.pgPool.end().catch(() => {});
    }
    this.pgPool = pool;
    this.activeMode = 'postgres';
    this.activeUrl = connectionUrl;
    return { version: String(res.rows[0]?.version || 'PostgreSQL'), latencyMs };
  }

  async testConnectionUrl(connectionUrl: string): Promise<{ ok: boolean; version?: string; latencyMs?: number; error?: string }> {
    let testPool: Pool | null = null;
    try {
      const start = Date.now();
      testPool = new Pool({
        connectionString: connectionUrl,
        max: 2,
        connectionTimeoutMillis: 6000,
        ssl: connectionUrl.includes('localhost') || connectionUrl.includes('127.0.0.1')
          ? undefined
          : { rejectUnauthorized: false },
      });
      const res = await testPool.query('SELECT version()');
      return {
        ok: true,
        version: String(res.rows[0]?.version || 'PostgreSQL'),
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    } finally {
      if (testPool) await testPool.end().catch(() => {});
    }
  }

  getStatus() {
    return {
      mode: this.activeMode,
      isExternal: this.activeMode === 'postgres',
      label: this.activeMode === 'postgres' ? 'External PostgreSQL' : 'Local Embedded PostgreSQL 16',
    };
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    await this.init();
    if (this.activeMode === 'postgres' && this.pgPool) {
      const res = await this.pgPool.query(sql, params);
      return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
    }
    if (!this.pglite) throw new Error('Database not initialized');
    const res = await this.pglite.query<T>(sql, params);
    if (/^\s*(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)/i.test(sql)) {
      this.scheduleCheckpointAndSnapshot();
    }
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  }

  async execRaw(sql: string): Promise<void> {
    await this.init();
    if (this.activeMode === 'postgres' && this.pgPool) {
      await this.pgPool.query(sql);
      return;
    }
    if (!this.pglite) throw new Error('Database not initialized');
    await this.pglite.exec(sql);
    this.scheduleCheckpointAndSnapshot();
  }

  async withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    await this.init();
    if (this.activeMode === 'postgres' && this.pgPool) {
      const client: PoolClient = await this.pgPool.connect();
      try {
        await client.query('BEGIN');
        const txExec: DbExecutor = {
          query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
            const res = await client.query(sql, params);
            return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
          },
        };
        const out = await fn(txExec);
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    if (!this.pglite) throw new Error('Database not initialized');
    const out = await this.pglite.transaction(async (pgTx) => {
      const txExec: DbExecutor = {
        query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
          const res = await pgTx.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
        },
      };
      return fn(txExec);
    });
    this.scheduleCheckpointAndSnapshot();
    return out;
  }

  // Enqueue mutation to outbox_replication_queue whenever mirror DB nodes exist
  async queueOutbox(tableName: string, recordId: string, operation: 'INSERT' | 'UPDATE' | 'DELETE', payload: unknown): Promise<void> {
    try {
      const mirrors = await this.query<{ id: string }>(
        `SELECT id FROM db_nodes WHERE role = 'mirror' AND is_active = true`
      );
      if (mirrors.rows.length === 0) return;
      for (const m of mirrors.rows) {
        await this.query(
          `INSERT INTO outbox_replication_queue (table_name, record_id, operation, payload, target_node_id, status)
           VALUES ($1, $2, $3, $4, $5, 'pending')`,
          [tableName, recordId, operation, JSON.stringify(payload ?? {}), m.id]
        );
      }
    } catch {
      // Do not fail primary request on non-critical outbox enqueue
    }
  }

  startHealthMonitor(): void {
    if (this.monitorTimer) return;
    this.monitorTimer = setInterval(() => {
      this.runHeartbeatCycle().catch(() => {});
    }, 10_000);
  }

  private async runHeartbeatCycle(): Promise<void> {
    try {
      const nodes = await this.query<{
        id: string;
        connection_url_encrypted: string;
        role: 'primary' | 'mirror';
        is_active: boolean;
      }>(`SELECT id, connection_url_encrypted, role, is_active FROM db_nodes WHERE is_active = true`);

      if (nodes.rows.length === 0) return;

      for (const node of nodes.rows) {
        const url = decryptSecret(node.connection_url_encrypted);
        if (!url) continue;
        const result = await this.testConnectionUrl(url);
        if (result.ok) {
          await this.query(
            `UPDATE db_nodes SET health_status = 'healthy', lag_ms = $1, last_heartbeat_at = NOW() WHERE id = $2`,
            [result.latencyMs ?? 0, node.id]
          );
          if (node.role === 'primary') this.consecutivePrimaryFailures = 0;
        } else {
          await this.query(
            `UPDATE db_nodes SET health_status = 'offline', last_heartbeat_at = NOW() WHERE id = $1`,
            [node.id]
          );
          if (node.role === 'primary') {
            this.consecutivePrimaryFailures++;
            if (this.consecutivePrimaryFailures >= 3) {
              await this.autoPromoteMirror();
            }
          }
        }
      }
    } catch {
      // Ignore transient heartbeat errors
    }
  }

  private async autoPromoteMirror(): Promise<void> {
    const healthyMirror = await this.query<{ id: string; connection_url_encrypted: string }>(
      `SELECT id, connection_url_encrypted FROM db_nodes
       WHERE role = 'mirror' AND is_active = true AND health_status = 'healthy'
       ORDER BY lag_ms ASC LIMIT 1`
    );
    if (healthyMirror.rows.length === 0) return;
    const target = healthyMirror.rows[0];
    const url = decryptSecret(target.connection_url_encrypted);
    if (!url) return;
    try {
      await this.connectExternalPg(url);
      await this.query(`UPDATE db_nodes SET role = 'mirror' WHERE role = 'primary'`);
      await this.query(`UPDATE db_nodes SET role = 'primary' WHERE id = $1`, [target.id]);
      this.consecutivePrimaryFailures = 0;
      console.warn('[DB Failover] Promoted mirror node to Primary:', target.id);
    } catch {
      // Mirror connection failed during promotion
    }
  }

  // Export selected/all tables with date range filter to gzipped JSON
  async exportBackupGzip(options: {
    range: 'all' | '7d' | '30d' | 'custom';
    from?: string;
    to?: string;
    tables?: string[];
  }): Promise<Buffer> {
    const allTables = [
      'site_settings', 'admin_roles', 'users', 'addresses', 'security_blocks',
      'categories', 'brands', 'category_attributes', 'products', 'product_variants', 'product_images',
      'flash_sales', 'flash_sale_items', 'vouchers', 'orders', 'order_items', 'payment_transactions',
      'courier_bookings', 'order_status_history', 'returns_refunds', 'reviews', 'product_questions',
      'cms_banners', 'cms_popups', 'popup_leads', 'cms_pages', 'delivery_zones', 'email_templates', 'audit_logs',
    ];
    const selected = options.tables && options.tables.length > 0
      ? allTables.filter((t) => options.tables!.includes(t))
      : allTables;

    let fromDate: Date | null = null;
    let toDate: Date | null = null;
    if (options.range === '7d') {
      fromDate = new Date(Date.now() - 7 * 86400_000);
    } else if (options.range === '30d') {
      fromDate = new Date(Date.now() - 30 * 86400_000);
    } else if (options.range === 'custom') {
      if (options.from) fromDate = new Date(options.from);
      if (options.to) toDate = new Date(options.to);
    }

    const dump: Record<string, unknown[]> = {};
    for (const tbl of selected) {
      // Check if table has created_at column
      const colCheck = await this.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name = 'created_at'`,
        [tbl]
      );
      if (colCheck.rows.length > 0 && (fromDate || toDate)) {
        const conds: string[] = [];
        const params: unknown[] = [];
        if (fromDate && !isNaN(fromDate.getTime())) {
          params.push(fromDate.toISOString());
          conds.push(`created_at >= $${params.length}`);
        }
        if (toDate && !isNaN(toDate.getTime())) {
          params.push(toDate.toISOString());
          conds.push(`created_at <= $${params.length}`);
        }
        const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
        const rows = await this.query(`SELECT * FROM ${tbl} ${where}`, params);
        dump[tbl] = rows.rows;
      } else {
        const rows = await this.query(`SELECT * FROM ${tbl}`);
        dump[tbl] = rows.rows;
      }
    }

    const payload = JSON.stringify({
      version: '3.0',
      exportedAt: new Date().toISOString(),
      range: options.range,
      tables: dump,
    });
    return zlib.gzipSync(Buffer.from(payload, 'utf8'));
  }

  async restoreBackupGzip(buffer: Buffer): Promise<{ restoredTables: number; restoredRows: number }> {
    let jsonStr = '';
    try {
      jsonStr = zlib.gunzipSync(buffer).toString('utf8');
    } catch {
      jsonStr = buffer.toString('utf8');
    }
    const parsed = JSON.parse(jsonStr) as { tables?: Record<string, Record<string, unknown>[]> };
    if (!parsed.tables || typeof parsed.tables !== 'object') {
      throw new Error('Invalid backup archive structure');
    }

    const allowedTables = new Set([
      'site_settings', 'admin_roles', 'users', 'addresses', 'security_blocks',
      'categories', 'brands', 'category_attributes', 'products', 'product_variants', 'product_images',
      'flash_sales', 'flash_sale_items', 'vouchers', 'orders', 'order_items', 'payment_transactions',
      'courier_bookings', 'order_status_history', 'returns_refunds', 'reviews', 'product_questions',
      'cms_banners', 'cms_popups', 'popup_leads', 'cms_pages', 'delivery_zones', 'email_templates',
    ]);

    let restoredTables = 0;
    let restoredRows = 0;

    await this.withTransaction(async (tx) => {
      for (const [tableName, rows] of Object.entries(parsed.tables!)) {
        if (!allowedTables.has(tableName) || !Array.isArray(rows) || rows.length === 0) continue;
        restoredTables++;
        for (const row of rows) {
          const cols = Object.keys(row).filter((c) => /^[a-z_][a-z0-9_]*$/.test(c));
          if (cols.length === 0) continue;
          const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
          const values = cols.map((c) => {
            const v = row[c];
            if (v !== null && typeof v === 'object') return JSON.stringify(v);
            return v;
          });
          await tx.query(
            `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
            values
          );
          restoredRows++;
        }
      }
    });

    return { restoredTables, restoredRows };
  }
}

export const db = new DbManager();
