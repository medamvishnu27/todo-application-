import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  ConnectedDevice,
  PlatformKind,
  ServerWsEvent,
  SyncMutation,
  TaskListId,
  TaskPriority,
  TodoItem,
} from './src/types/todo.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const SPACE_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
const TASK_ID_REGEX = /^[a-zA-Z0-9_-]{4,80}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_LISTS: Set<TaskListId> = new Set(['inbox', 'work', 'personal', 'errands']);
const VALID_PRIORITIES: Set<TaskPriority> = new Set(['low', 'normal', 'high']);
const VALID_PLATFORMS: Set<PlatformKind> = new Set(['desktop', 'mobile', 'tablet']);
const MAX_TASKS_PER_SPACE = 500;

interface SpaceRecord {
  spaceId: string;
  tasks: TodoItem[];
  updatedAt: number;
}

interface RoomClient {
  ws: WebSocket;
  device: ConnectedDevice;
  spaceId: string;
}

const spaceCache = new Map<string, SpaceRecord>();
const writeQueues = new Map<string, Promise<void>>();
const rooms = new Map<string, Set<RoomClient>>();

function isValidSpaceId(value: unknown): value is string {
  return typeof value === 'string' && SPACE_ID_REGEX.test(value);
}

function getSpaceFilePath(spaceId: string): string {
  if (!isValidSpaceId(spaceId)) {
    throw new Error('Invalid space identifier.');
  }
  const resolved = path.resolve(DATA_DIR, `${spaceId}.json`);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Path confinement check failed.');
  }
  return resolved;
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeTask(raw: unknown): TodoItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const id = typeof obj.id === 'string' && TASK_ID_REGEX.test(obj.id) ? obj.id : '';
  const title = sanitizeText(obj.title, 240);
  if (!id || !title) return null;

  const notes = sanitizeText(obj.notes, 1000);
  const completed = Boolean(obj.completed);
  const list: TaskListId = VALID_LISTS.has(obj.list as TaskListId) ? (obj.list as TaskListId) : 'inbox';
  const priority: TaskPriority = VALID_PRIORITIES.has(obj.priority as TaskPriority)
    ? (obj.priority as TaskPriority)
    : 'normal';
  const dueDate =
    typeof obj.dueDate === 'string' && DATE_REGEX.test(obj.dueDate) ? obj.dueDate : null;
  const now = Date.now();
  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : now;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : now;
  const order = typeof obj.order === 'number' && Number.isFinite(obj.order) ? obj.order : createdAt;

  return {
    id,
    title,
    notes,
    completed,
    list,
    priority,
    dueDate,
    createdAt,
    updatedAt,
    order,
  };
}

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function loadSpace(spaceId: string): Promise<SpaceRecord> {
  const cached = spaceCache.get(spaceId);
  if (cached) return cached;

  await ensureDataDir();
  const filePath = getSpaceFilePath(spaceId);
  try {
    const content = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(content) as Partial<SpaceRecord>;
    const tasks = Array.isArray(parsed.tasks)
      ? parsed.tasks.map(sanitizeTask).filter((t): t is TodoItem => t !== null).slice(0, MAX_TASKS_PER_SPACE)
      : [];
    const record: SpaceRecord = {
      spaceId,
      tasks,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
    spaceCache.set(spaceId, record);
    return record;
  } catch {
    const record: SpaceRecord = {
      spaceId,
      tasks: [],
      updatedAt: Date.now(),
    };
    spaceCache.set(spaceId, record);
    return record;
  }
}

function schedulePersist(record: SpaceRecord): Promise<void> {
  const previous = writeQueues.get(record.spaceId) ?? Promise.resolve();
  const snapshot = JSON.stringify(record, null, 2);
  const next = previous
    .catch(() => {})
    .then(async () => {
      await ensureDataDir();
      const targetPath = getSpaceFilePath(record.spaceId);
      const tmpPath = `${targetPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
      await fs.writeFile(tmpPath, snapshot, 'utf8');
      await fs.rename(tmpPath, targetPath);
    });
  writeQueues.set(record.spaceId, next);
  return next;
}

function getRoomDevices(spaceId: string): ConnectedDevice[] {
  const clients = rooms.get(spaceId);
  if (!clients) return [];
  return Array.from(clients).map((c) => c.device);
}

function broadcastToRoom(spaceId: string, event: ServerWsEvent, excludeWs?: WebSocket): void {
  const clients = rooms.get(spaceId);
  if (!clients) return;
  const payload = JSON.stringify(event);
  for (const client of clients) {
    if (client.ws !== excludeWs && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

async function applyMutation(
  spaceId: string,
  mutation: SyncMutation
): Promise<{ event: ServerWsEvent; changed: boolean }> {
  const record = await loadSpace(spaceId);

  switch (mutation.type) {
    case 'task:create': {
      const clean = sanitizeTask(mutation.task);
      if (!clean) {
        return {
          event: { type: 'sync:error', message: 'Invalid task payload.', clientMutationId: mutation.clientMutationId },
          changed: false,
        };
      }
      const existing = record.tasks.find((t) => t.id === clean.id);
      if (existing) {
        return {
          event: { type: 'task:created', task: existing, clientMutationId: mutation.clientMutationId },
          changed: false,
        };
      }
      if (record.tasks.length >= MAX_TASKS_PER_SPACE) {
        return {
          event: {
            type: 'sync:error',
            message: `Task limit (${MAX_TASKS_PER_SPACE}) reached for this workspace.`,
            clientMutationId: mutation.clientMutationId,
          },
          changed: false,
        };
      }
      record.tasks = [clean, ...record.tasks];
      record.updatedAt = Date.now();
      await schedulePersist(record);
      return {
        event: { type: 'task:created', task: clean, clientMutationId: mutation.clientMutationId },
        changed: true,
      };
    }

    case 'task:update': {
      const idx = record.tasks.findIndex((t) => t.id === mutation.id);
      if (idx === -1) {
        return {
          event: { type: 'sync:ack', clientMutationId: mutation.clientMutationId },
          changed: false,
        };
      }
      const current = record.tasks[idx];
      if (typeof mutation.updatedAt === 'number' && mutation.updatedAt < current.updatedAt) {
        return {
          event: { type: 'task:updated', task: current, clientMutationId: mutation.clientMutationId },
          changed: false,
        };
      }

      const patch = mutation.patch ?? {};
      const nextTitle =
        patch.title !== undefined ? sanitizeText(patch.title, 240) : current.title;
      if (!nextTitle) {
        return {
          event: { type: 'sync:error', message: 'Task title cannot be empty.', clientMutationId: mutation.clientMutationId },
          changed: false,
        };
      }

      const updated: TodoItem = {
        ...current,
        title: nextTitle,
        notes: patch.notes !== undefined ? sanitizeText(patch.notes, 1000) : current.notes,
        completed: patch.completed !== undefined ? Boolean(patch.completed) : current.completed,
        list:
          patch.list !== undefined && VALID_LISTS.has(patch.list)
            ? patch.list
            : current.list,
        priority:
          patch.priority !== undefined && VALID_PRIORITIES.has(patch.priority)
            ? patch.priority
            : current.priority,
        dueDate:
          patch.dueDate !== undefined
            ? typeof patch.dueDate === 'string' && DATE_REGEX.test(patch.dueDate)
              ? patch.dueDate
              : null
            : current.dueDate,
        order:
          patch.order !== undefined && typeof patch.order === 'number' && Number.isFinite(patch.order)
            ? patch.order
            : current.order,
        updatedAt:
          typeof mutation.updatedAt === 'number' && Number.isFinite(mutation.updatedAt)
            ? mutation.updatedAt
            : Date.now(),
      };

      record.tasks[idx] = updated;
      record.updatedAt = Date.now();
      await schedulePersist(record);
      return {
        event: { type: 'task:updated', task: updated, clientMutationId: mutation.clientMutationId },
        changed: true,
      };
    }

    case 'task:delete': {
      const prevLen = record.tasks.length;
      record.tasks = record.tasks.filter((t) => t.id !== mutation.id);
      if (record.tasks.length !== prevLen) {
        record.updatedAt = Date.now();
        await schedulePersist(record);
        return {
          event: { type: 'task:deleted', id: mutation.id, clientMutationId: mutation.clientMutationId },
          changed: true,
        };
      }
      return {
        event: { type: 'task:deleted', id: mutation.id, clientMutationId: mutation.clientMutationId },
        changed: false,
      };
    }

    case 'task:clearCompleted': {
      const remaining = record.tasks.filter((t) => !t.completed);
      const changed = remaining.length !== record.tasks.length;
      if (changed) {
        record.tasks = remaining;
        record.updatedAt = Date.now();
        await schedulePersist(record);
      }
      return {
        event: { type: 'tasks:replaced', tasks: record.tasks, clientMutationId: mutation.clientMutationId },
        changed,
      };
    }

    case 'task:import': {
      const incoming = Array.isArray(mutation.tasks)
        ? mutation.tasks.map(sanitizeTask).filter((t): t is TodoItem => t !== null)
        : [];
      const mergedMap = new Map<string, TodoItem>();
      for (const existing of record.tasks) {
        mergedMap.set(existing.id, existing);
      }
      for (const item of incoming) {
        const current = mergedMap.get(item.id);
        if (!current || item.updatedAt >= current.updatedAt) {
          mergedMap.set(item.id, item);
        }
      }
      record.tasks = Array.from(mergedMap.values())
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_TASKS_PER_SPACE);
      record.updatedAt = Date.now();
      await schedulePersist(record);
      return {
        event: { type: 'tasks:replaced', tasks: record.tasks, clientMutationId: mutation.clientMutationId },
        changed: true,
      };
    }

    default:
      return {
        event: { type: 'sync:error', message: 'Unsupported mutation type.' },
        changed: false,
      };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get('/api/spaces/:spaceId/tasks', async (req, res) => {
    const { spaceId } = req.params;
    if (!isValidSpaceId(spaceId)) {
      res.status(400).json({ error: 'Invalid sync space code.' });
      return;
    }
    const record = await loadSpace(spaceId);
    res.json({
      spaceId: record.spaceId,
      tasks: record.tasks,
      devices: getRoomDevices(spaceId),
      serverTime: Date.now(),
    });
  });

  app.post('/api/spaces/:spaceId/mutations', async (req, res) => {
    const { spaceId } = req.params;
    if (!isValidSpaceId(spaceId)) {
      res.status(400).json({ error: 'Invalid sync space code.' });
      return;
    }
    const mutations = Array.isArray(req.body?.mutations) ? (req.body.mutations as SyncMutation[]) : [];
    if (mutations.length === 0 || mutations.length > 100) {
      res.status(400).json({ error: 'Provide between 1 and 100 mutations.' });
      return;
    }

    for (const mutation of mutations) {
      const { event, changed } = await applyMutation(spaceId, mutation);
      if (changed) {
        broadcastToRoom(spaceId, event);
      }
    }

    const record = await loadSpace(spaceId);
    res.json({
      spaceId: record.spaceId,
      tasks: record.tasks,
      serverTime: Date.now(),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 64 * 1024,
  });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
      const spaceId = url.searchParams.get('space') ?? '';
      if (!isValidSpaceId(spaceId)) {
        ws.close(1008, 'Invalid space ID');
        return;
      }

      const rawPlatform = url.searchParams.get('platform') ?? 'desktop';
      const platform: PlatformKind = VALID_PLATFORMS.has(rawPlatform as PlatformKind)
        ? (rawPlatform as PlatformKind)
        : 'desktop';
      const label = sanitizeText(url.searchParams.get('label') ?? 'Web Browser', 48) || 'Web Browser';
      const clientId =
        sanitizeText(url.searchParams.get('clientId'), 48) ||
        crypto.randomBytes(6).toString('hex');

      const client: RoomClient = {
        ws,
        spaceId,
        device: {
          clientId,
          label,
          platform,
          connectedAt: Date.now(),
        },
      };

      if (!rooms.has(spaceId)) {
        rooms.set(spaceId, new Set());
      }
      rooms.get(spaceId)!.add(client);

      const record = await loadSpace(spaceId);
      const initPayload: ServerWsEvent = {
        type: 'sync:init',
        spaceId,
        tasks: record.tasks,
        devices: getRoomDevices(spaceId),
        serverTime: Date.now(),
      };
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(initPayload));
      }

      broadcastToRoom(
        spaceId,
        { type: 'presence:update', devices: getRoomDevices(spaceId) },
        ws
      );

      ws.on('message', async (raw) => {
        try {
          const parsed = JSON.parse(raw.toString()) as SyncMutation | { type: 'ping' };
          if (!parsed || typeof parsed !== 'object') return;
          if (parsed.type === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'pong' }));
            }
            return;
          }

          const { event, changed } = await applyMutation(spaceId, parsed as SyncMutation);
          if (ws.readyState === WebSocket.OPEN && 'clientMutationId' in parsed && parsed.clientMutationId) {
            ws.send(JSON.stringify({ type: 'sync:ack', clientMutationId: parsed.clientMutationId }));
          }
          if (changed) {
            broadcastToRoom(spaceId, event, ws);
          } else if (event.type === 'sync:error' && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(event));
          }
        } catch {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'sync:error', message: 'Malformed sync message.' }));
          }
        }
      });

      ws.on('close', () => {
        const room = rooms.get(spaceId);
        if (room) {
          room.delete(client);
          if (room.size === 0) {
            rooms.delete(spaceId);
          } else {
            broadcastToRoom(spaceId, {
              type: 'presence:update',
              devices: getRoomDevices(spaceId),
            });
          }
        }
      });
    } catch {
      ws.close(1011, 'Server error');
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Clearlist sync server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
