import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConnectedDevice,
  ServerWsEvent,
  SyncMutation,
  TaskListId,
  TaskPriority,
  TodoItem,
} from '../types/todo';
import { detectDeviceMeta, generateRandomId, isValidSpaceId } from '../utils/device';

export type SyncConnectionState = 'connecting' | 'synced' | 'offline';

const SPACE_STORAGE_KEY = 'clearlist_space_id';

function getInitialSpaceId(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('space')?.trim() ?? '';
    if (isValidSpaceId(fromUrl)) {
      try {
        localStorage.setItem(SPACE_STORAGE_KEY, fromUrl);
      } catch {
        // Ignore storage restrictions
      }
      return fromUrl;
    }
    try {
      const saved = localStorage.getItem(SPACE_STORAGE_KEY) ?? '';
      if (isValidSpaceId(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage restrictions
    }
  }
  const fresh = generateRandomId('cl');
  try {
    localStorage.setItem(SPACE_STORAGE_KEY, fresh);
  } catch {
    // Ignore storage restrictions
  }
  return fresh;
}

function tasksCacheKey(spaceId: string): string {
  return `clearlist_tasks_${spaceId}`;
}

function queueCacheKey(spaceId: string): string {
  return `clearlist_queue_${spaceId}`;
}

function loadCachedTasks(spaceId: string): TodoItem[] {
  try {
    const raw = localStorage.getItem(tasksCacheKey(spaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedTasks(spaceId: string, tasks: TodoItem[]): void {
  try {
    localStorage.setItem(tasksCacheKey(spaceId), JSON.stringify(tasks));
  } catch {
    // Ignore quota errors
  }
}

function loadCachedQueue(spaceId: string): SyncMutation[] {
  try {
    const raw = localStorage.getItem(queueCacheKey(spaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCachedQueue(spaceId: string, queue: SyncMutation[]): void {
  try {
    localStorage.setItem(queueCacheKey(spaceId), JSON.stringify(queue));
  } catch {
    // Ignore quota errors
  }
}

function applyLocalMutation(tasks: TodoItem[], mutation: SyncMutation): TodoItem[] {
  switch (mutation.type) {
    case 'task:create': {
      if (tasks.some((t) => t.id === mutation.task.id)) return tasks;
      return [mutation.task, ...tasks];
    }
    case 'task:update': {
      return tasks.map((t) => {
        if (t.id !== mutation.id) return t;
        if (mutation.updatedAt < t.updatedAt) return t;
        return {
          ...t,
          ...mutation.patch,
          updatedAt: mutation.updatedAt,
        };
      });
    }
    case 'task:delete': {
      return tasks.filter((t) => t.id !== mutation.id);
    }
    case 'task:clearCompleted': {
      return tasks.filter((t) => !t.completed);
    }
    case 'task:import': {
      const merged = new Map<string, TodoItem>();
      for (const existing of tasks) merged.set(existing.id, existing);
      for (const item of mutation.tasks) {
        const current = merged.get(item.id);
        if (!current || item.updatedAt >= current.updatedAt) {
          merged.set(item.id, item);
        }
      }
      return Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt);
    }
    default:
      return tasks;
  }
}

export function useSyncedTodos() {
  const [spaceId, setSpaceId] = useState<string>(() => getInitialSpaceId());
  const [tasks, setTasks] = useState<TodoItem[]>(() => loadCachedTasks(spaceId));
  const [pendingQueue, setPendingQueue] = useState<SyncMutation[]>(() => loadCachedQueue(spaceId));
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [connectionState, setConnectionState] = useState<SyncConnectionState>('connecting');
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const deviceMeta = useMemo(() => detectDeviceMeta(), []);
  const wsRef = useRef<WebSocket | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const pendingQueueRef = useRef<SyncMutation[]>(pendingQueue);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    pendingQueueRef.current = pendingQueue;
    saveCachedQueue(spaceId, pendingQueue);
  }, [pendingQueue, spaceId]);

  useEffect(() => {
    saveCachedTasks(spaceId, tasks);
  }, [tasks, spaceId]);

  // Keep URL query parameter synchronized with active space
  useEffect(() => {
    try {
      localStorage.setItem(SPACE_STORAGE_KEY, spaceId);
      const url = new URL(window.location.href);
      if (url.searchParams.get('space') !== spaceId) {
        url.searchParams.set('space', spaceId);
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore history/storage restrictions
    }
  }, [spaceId]);

  // Cross-tab synchronization via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(`clearlist_tab_${spaceId}`);
    channelRef.current = channel;

    channel.onmessage = (event) => {
      const data = event.data as { sourceClientId?: string; mutation?: SyncMutation };
      if (!data?.mutation) return;
      setTasks((prev) => applyLocalMutation(prev, data.mutation!));
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [spaceId]);

  // WebSocket real-time synchronization & reconnection
  useEffect(() => {
    let disposed = false;

    const cached = loadCachedTasks(spaceId);
    setTasks(cached);
    setPendingQueue(loadCachedQueue(spaceId));
    setIsInitialLoading(cached.length === 0);
    setConnectionState('connecting');
    setSyncError(null);

    const flushPendingViaWs = (ws: WebSocket) => {
      const queue = pendingQueueRef.current;
      if (queue.length === 0 || ws.readyState !== WebSocket.OPEN) return;
      for (const mutation of queue) {
        ws.send(JSON.stringify(mutation));
      }
    };

    const connect = () => {
      if (disposed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        space: spaceId,
        platform: deviceMeta.platform,
        label: deviceMeta.label,
        clientId: deviceMeta.clientId,
      });
      const wsUrl = `${protocol}//${window.location.host}/ws?${params.toString()}`;

      setConnectionState('connecting');
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const heartbeat = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25000);

      ws.onopen = () => {
        if (disposed) return;
        reconnectAttemptRef.current = 0;
        setConnectionState('synced');
        setSyncError(null);
        flushPendingViaWs(ws);
      };

      ws.onmessage = (msg) => {
        if (disposed) return;
        try {
          const event = JSON.parse(msg.data) as ServerWsEvent | { type: 'pong' };
          if (!event || typeof event !== 'object' || event.type === 'pong') return;

          switch (event.type) {
            case 'sync:init': {
              let nextTasks = event.tasks;
              for (const queued of pendingQueueRef.current) {
                nextTasks = applyLocalMutation(nextTasks, queued);
              }
              setTasks(nextTasks);
              setDevices(event.devices);
              setIsInitialLoading(false);
              setLastSyncedAt(event.serverTime);
              break;
            }
            case 'sync:ack': {
              setPendingQueue((prev) =>
                prev.filter((item) => item.clientMutationId !== event.clientMutationId)
              );
              setLastSyncedAt(Date.now());
              break;
            }
            case 'task:created': {
              setTasks((prev) => {
                if (prev.some((t) => t.id === event.task.id)) return prev;
                return [event.task, ...prev];
              });
              setLastSyncedAt(Date.now());
              break;
            }
            case 'task:updated': {
              setTasks((prev) =>
                prev.map((t) => {
                  if (t.id !== event.task.id) return t;
                  return event.task.updatedAt >= t.updatedAt ? event.task : t;
                })
              );
              setLastSyncedAt(Date.now());
              break;
            }
            case 'task:deleted': {
              setTasks((prev) => prev.filter((t) => t.id !== event.id));
              setLastSyncedAt(Date.now());
              break;
            }
            case 'tasks:replaced': {
              let nextTasks = event.tasks;
              for (const queued of pendingQueueRef.current) {
                nextTasks = applyLocalMutation(nextTasks, queued);
              }
              setTasks(nextTasks);
              setLastSyncedAt(Date.now());
              break;
            }
            case 'presence:update': {
              setDevices(event.devices);
              break;
            }
            case 'sync:error': {
              setSyncError(event.message);
              if (event.clientMutationId) {
                setPendingQueue((prev) =>
                  prev.filter((item) => item.clientMutationId !== event.clientMutationId)
                );
              }
              break;
            }
          }
        } catch {
          // Ignore invalid payloads
        }
      };

      ws.onclose = () => {
        window.clearInterval(heartbeat);
        if (disposed) return;
        wsRef.current = null;
        setConnectionState('offline');
        setIsInitialLoading(false);

        const attempt = reconnectAttemptRef.current;
        const delayMs = Math.min(1000 * Math.pow(1.8, attempt), 10000);
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        // Closed handler handles reconnect cleanly
      };
    };

    connect();

    const handleOnline = () => {
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        reconnectAttemptRef.current = 0;
        connect();
      }
    };

    window.addEventListener('online', handleOnline);

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [spaceId, deviceMeta]);

  const dispatchMutation = useCallback(
    (mutation: SyncMutation) => {
      setSyncError(null);
      setTasks((prev) => applyLocalMutation(prev, mutation));
      channelRef.current?.postMessage({ mutation });

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        setPendingQueue((prev) => [...prev, mutation]);
        ws.send(JSON.stringify(mutation));
      } else {
        setPendingQueue((prev) => [...prev, mutation]);
      }
    },
    []
  );

  const addTask = useCallback(
    (input: {
      title: string;
      notes?: string;
      list: TaskListId;
      priority: TaskPriority;
      dueDate: string | null;
    }) => {
      const trimmedTitle = input.title.trim();
      if (!trimmedTitle) return;
      const now = Date.now();
      const task: TodoItem = {
        id: generateRandomId('tsk'),
        title: trimmedTitle.slice(0, 240),
        notes: (input.notes ?? '').trim().slice(0, 1000),
        completed: false,
        list: input.list,
        priority: input.priority,
        dueDate: input.dueDate,
        createdAt: now,
        updatedAt: now,
        order: now,
      };
      dispatchMutation({
        type: 'task:create',
        clientMutationId: generateRandomId('mut'),
        task,
      });
    },
    [dispatchMutation]
  );

  const updateTask = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          TodoItem,
          'title' | 'notes' | 'completed' | 'list' | 'priority' | 'dueDate' | 'order'
        >
      >
    ) => {
      dispatchMutation({
        type: 'task:update',
        clientMutationId: generateRandomId('mut'),
        id,
        patch,
        updatedAt: Date.now(),
      });
    },
    [dispatchMutation]
  );

  const toggleTask = useCallback(
    (task: TodoItem) => {
      updateTask(task.id, { completed: !task.completed });
    },
    [updateTask]
  );

  const deleteTask = useCallback(
    (id: string) => {
      dispatchMutation({
        type: 'task:delete',
        clientMutationId: generateRandomId('mut'),
        id,
      });
    },
    [dispatchMutation]
  );

  const clearCompleted = useCallback(() => {
    dispatchMutation({
      type: 'task:clearCompleted',
      clientMutationId: generateRandomId('mut'),
    });
  }, [dispatchMutation]);

  const importTasks = useCallback(
    (imported: TodoItem[]) => {
      if (imported.length === 0) return;
      dispatchMutation({
        type: 'task:import',
        clientMutationId: generateRandomId('mut'),
        tasks: imported,
      });
    },
    [dispatchMutation]
  );

  const switchSpace = useCallback((nextSpaceId: string) => {
    if (!isValidSpaceId(nextSpaceId)) return false;
    setSpaceId(nextSpaceId);
    return true;
  }, []);

  const createNewSpace = useCallback(() => {
    const fresh = generateRandomId('cl');
    setSpaceId(fresh);
    return fresh;
  }, []);

  return {
    spaceId,
    tasks,
    devices,
    currentClientId: deviceMeta.clientId,
    connectionState,
    pendingCount: pendingQueue.length,
    isInitialLoading,
    lastSyncedAt,
    syncError,
    addTask,
    updateTask,
    toggleTask,
    deleteTask,
    clearCompleted,
    importTasks,
    switchSpace,
    createNewSpace,
  };
}
