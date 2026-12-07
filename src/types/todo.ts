export type TaskListId = 'inbox' | 'work' | 'personal' | 'errands';

export type TaskPriority = 'low' | 'normal' | 'high';

export type SmartFilter = 'all' | 'today' | 'upcoming' | 'completed';

export type SortMode = 'manual' | 'dueDate' | 'priority' | 'created';

export type PlatformKind = 'desktop' | 'mobile' | 'tablet';

export interface TodoItem {
  id: string;
  title: string;
  notes: string;
  completed: boolean;
  list: TaskListId;
  priority: TaskPriority;
  dueDate: string | null; // YYYY-MM-DD or null
  createdAt: number;
  updatedAt: number;
  order: number;
}

export interface ConnectedDevice {
  clientId: string;
  label: string;
  platform: PlatformKind;
  connectedAt: number;
}

export type SyncMutation =
  | {
      type: 'task:create';
      clientMutationId: string;
      task: TodoItem;
    }
  | {
      type: 'task:update';
      clientMutationId: string;
      id: string;
      patch: Partial<
        Pick<
          TodoItem,
          'title' | 'notes' | 'completed' | 'list' | 'priority' | 'dueDate' | 'order'
        >
      >;
      updatedAt: number;
    }
  | {
      type: 'task:delete';
      clientMutationId: string;
      id: string;
    }
  | {
      type: 'task:clearCompleted';
      clientMutationId: string;
    }
  | {
      type: 'task:import';
      clientMutationId: string;
      tasks: TodoItem[];
    };

export type ServerWsEvent =
  | {
      type: 'sync:init';
      spaceId: string;
      tasks: TodoItem[];
      devices: ConnectedDevice[];
      serverTime: number;
    }
  | {
      type: 'task:created';
      task: TodoItem;
      clientMutationId?: string;
    }
  | {
      type: 'task:updated';
      task: TodoItem;
      clientMutationId?: string;
    }
  | {
      type: 'task:deleted';
      id: string;
      clientMutationId?: string;
    }
  | {
      type: 'tasks:replaced';
      tasks: TodoItem[];
      clientMutationId?: string;
    }
  | {
      type: 'presence:update';
      devices: ConnectedDevice[];
    }
  | {
      type: 'sync:ack';
      clientMutationId: string;
    }
  | {
      type: 'sync:error';
      message: string;
      clientMutationId?: string;
    };

export const TASK_LISTS: { id: TaskListId; label: string }[] = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'work', label: 'Work' },
  { id: 'personal', label: 'Personal' },
  { id: 'errands', label: 'Errands' },
];
