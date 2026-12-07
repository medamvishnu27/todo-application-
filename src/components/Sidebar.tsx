import { Inbox, Briefcase, Home, ShoppingBag, RefreshCw, Laptop } from 'lucide-react';
import type { SyncConnectionState } from '../hooks/useSyncedTodos';
import type { ConnectedDevice, TaskListId } from '../types/todo';
import { TASK_LISTS } from '../types/todo';

interface SidebarProps {
  selectedList: TaskListId | null;
  onSelectList: (list: TaskListId) => void;
  listCounts: Record<TaskListId, number>;
  connectionState: SyncConnectionState;
  pendingCount: number;
  devices: ConnectedDevice[];
  lastSyncedAt: number | null;
  onOpenSyncModal: () => void;
}

const LIST_ICONS: Record<TaskListId, typeof Inbox> = {
  inbox: Inbox,
  work: Briefcase,
  personal: Home,
  errands: ShoppingBag,
};

export function Sidebar({
  selectedList,
  onSelectList,
  listCounts,
  connectionState,
  pendingCount,
  devices,
  lastSyncedAt,
  onOpenSyncModal,
}: SidebarProps) {
  const statusLabel =
    connectionState === 'synced'
      ? pendingCount > 0
        ? `Syncing ${pendingCount}`
        : 'Synced'
      : connectionState === 'connecting'
      ? 'Connecting'
      : pendingCount > 0
      ? `Offline · ${pendingCount} queued`
      : 'Offline cache active';

  const statusColorClass =
    connectionState === 'synced'
      ? 'text-emerald-700 dark:text-emerald-400'
      : connectionState === 'connecting'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-slate-600 dark:text-slate-400';

  const indicatorColorClass =
    connectionState === 'synced'
      ? 'bg-emerald-600 dark:bg-emerald-500'
      : connectionState === 'connecting'
      ? 'bg-amber-500'
      : 'bg-slate-400 dark:bg-slate-500';

  const formattedSyncTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Waiting';

  return (
    <aside className="hidden lg:flex flex-col w-64 shrink-0 gap-8 pt-1">
      {/* Lists section */}
      <div>
        <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-3 mb-2">
          Lists
        </h2>
        <div className="space-y-0.5">
          {TASK_LISTS.map((item) => {
            const Icon = LIST_ICONS[item.id];
            const isSelected = selectedList === item.id;
            const count = listCounts[item.id] ?? 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectList(item.id)}
                className={`w-full flex items-center justify-between px-3 min-h-[40px] rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isSelected
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-900/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Real-time sync summary */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-6 px-3">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Sync status</span>
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusColorClass}`}>
            <span className={`w-2 h-2 rounded-full ${indicatorColorClass}`} aria-hidden="true" />
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Laptop className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <span>Active devices</span>
            </span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {Math.max(devices.length, 1)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <span>Last synced</span>
            </span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {formattedSyncTime}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSyncModal}
          className="mt-4 w-full py-2 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Link another device
        </button>
      </div>
    </aside>
  );
}
