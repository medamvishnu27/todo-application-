import { useMemo, useRef, useState } from 'react';
import { Search, CheckCircle2, Sun, Moon } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { SyncDevicesModal } from './components/SyncDevicesModal';
import { TaskComposer } from './components/TaskComposer';
import { TaskRow } from './components/TaskRow';
import { TopBar } from './components/TopBar';
import { useSyncedTodos } from './hooks/useSyncedTodos';
import { useTheme } from './hooks/useTheme';
import type { SmartFilter, SortMode, TaskListId, TaskPriority, TodoItem } from './types/todo';
import { TASK_LISTS } from './types/todo';
import { getTodayIso } from './utils/device';

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

const SMART_FILTER_TITLES: Record<SmartFilter, string> = {
  all: 'All Tasks',
  today: 'Today',
  upcoming: 'Upcoming',
  completed: 'Completed',
};

export default function App() {
  const { theme, setTheme } = useTheme();
  const {
    spaceId,
    tasks,
    devices,
    currentClientId,
    connectionState,
    pendingCount,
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
  } = useSyncedTodos();

  const [activeSmartFilter, setActiveSmartFilter] = useState<SmartFilter | null>('all');
  const [selectedList, setSelectedList] = useState<TaskListId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('created');
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectSmartFilter = (filter: SmartFilter) => {
    setActiveSmartFilter(filter);
    setSelectedList(null);
  };

  const handleSelectList = (list: TaskListId) => {
    setSelectedList(list);
    setActiveSmartFilter(null);
  };

  const todayIso = getTodayIso();

  const listCounts = useMemo(() => {
    const counts: Record<TaskListId, number> = {
      inbox: 0,
      work: 0,
      personal: 0,
      errands: 0,
    };
    for (const task of tasks) {
      if (!task.completed) {
        counts[task.list] = (counts[task.list] ?? 0) + 1;
      }
    }
    return counts;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const listFiltered = tasks.filter((task) => {
      if (selectedList) {
        if (task.list !== selectedList) return false;
      } else if (activeSmartFilter) {
        if (activeSmartFilter === 'today') {
          if (task.completed) return false;
          if (!task.dueDate || task.dueDate > todayIso) return false;
        } else if (activeSmartFilter === 'upcoming') {
          if (task.completed) return false;
          if (!task.dueDate || task.dueDate <= todayIso) return false;
        } else if (activeSmartFilter === 'completed') {
          if (!task.completed) return false;
        }
      }

      if (query) {
        const matchTitle = task.title.toLowerCase().includes(query);
        const matchNotes = task.notes.toLowerCase().includes(query);
        if (!matchTitle && !matchNotes) return false;
      }

      return true;
    });

    const sorted = [...listFiltered].sort((a: TodoItem, b: TodoItem) => {
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }
      if (sortMode === 'priority') {
        const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
        if (diff !== 0) return diff;
      } else if (sortMode === 'dueDate') {
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
      }
      return b.createdAt - a.createdAt;
    });

    return sorted;
  }, [tasks, selectedList, activeSmartFilter, searchQuery, sortMode, todayIso]);

  const remainingCount = useMemo(
    () => filteredTasks.filter((t) => !t.completed).length,
    [filteredTasks]
  );

  const completedInViewCount = useMemo(
    () => filteredTasks.filter((t) => t.completed).length,
    [filteredTasks]
  );

  const viewTitle = selectedList
    ? TASK_LISTS.find((l) => l.id === selectedList)?.label ?? 'Tasks'
    : SMART_FILTER_TITLES[activeSmartFilter ?? 'all'];

  const mobileSyncLabel =
    connectionState === 'synced'
      ? `${Math.max(devices.length, 1)} ${devices.length === 1 ? 'device' : 'devices'} synced`
      : connectionState === 'connecting'
      ? 'Connecting...'
      : pendingCount > 0
      ? `Offline · ${pendingCount} queued`
      : 'Offline mode';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-150">
      <TopBar
        activeSmartFilter={activeSmartFilter}
        onSelectSmartFilter={handleSelectSmartFilter}
        onOpenSyncModal={() => setIsSyncModalOpen(true)}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Mobile & Tablet horizontal filter strip */}
        <div className="lg:hidden mb-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>Cross-platform sync</span>
            <button
              type="button"
              onClick={() => setIsSyncModalOpen(true)}
              className="font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              {mobileSyncLabel}
            </button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(['all', 'today', 'upcoming', 'completed'] as SmartFilter[]).map((filter) => {
              const active = activeSmartFilter === filter && !selectedList;
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => handleSelectSmartFilter(filter)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {SMART_FILTER_TITLES[filter]}
                </button>
              );
            })}
            {TASK_LISTS.map((list) => {
              const active = selectedList === list.id;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => handleSelectList(list.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {list.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-start gap-8 lg:gap-12">
          <Sidebar
            selectedList={selectedList}
            onSelectList={handleSelectList}
            listCounts={listCounts}
            connectionState={connectionState}
            pendingCount={pendingCount}
            devices={devices}
            lastSyncedAt={lastSyncedAt}
            onOpenSyncModal={() => setIsSyncModalOpen(true)}
          />

          {/* Main Task Workspace */}
          <section className="flex-1 min-w-0 max-w-4xl">
            {syncError && (
              <div
                role="alert"
                className="mb-4 px-4 py-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl text-xs sm:text-sm text-red-800 dark:text-red-300"
              >
                {syncError}
              </div>
            )}

            {/* Header & Search/Sort/Theme Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                  {viewTitle}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{remainingCount} remaining</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 sm:w-52 min-w-[160px]">
                  <Search
                    className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tasks..."
                    aria-label="Search tasks"
                    className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  aria-label="Sort tasks"
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500"
                >
                  <option value="created">Newest</option>
                  <option value="dueDate">Due Date</option>
                  <option value="priority">Priority</option>
                </select>

                {/* Light / Dark Mode Segmented Switcher */}
                <div
                  role="group"
                  aria-label="Color theme"
                  className="inline-flex items-center p-1 bg-slate-200/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-lg shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    aria-pressed={theme === 'light'}
                    aria-label="Light mode"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                      theme === 'light'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    aria-pressed={theme === 'dark'}
                    aria-label="Dark mode"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                      theme === 'dark'
                        ? 'bg-slate-900 text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Dark</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Add Composer */}
            <div className="mb-6">
              <TaskComposer
                key={`${selectedList ?? 'inbox'}-${activeSmartFilter ?? 'none'}`}
                defaultList={selectedList ?? 'inbox'}
                defaultDueDate={activeSmartFilter === 'today' ? todayIso : null}
                onAddTask={addTask}
                inputRef={composerInputRef}
              />
            </div>

            {/* Task List Container */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {isInitialLoading ? (
                <div className="divide-y divide-slate-200 dark:divide-slate-800" aria-label="Loading tasks">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="px-4 py-4 flex items-center gap-3 animate-pulse">
                      <div className="w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-2/3" />
                        <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-1/3" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="py-14 px-6 text-center">
                  <CheckCircle2
                    className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-3"
                    aria-hidden="true"
                  />
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {searchQuery.trim()
                      ? 'No matching tasks'
                      : `No tasks in ${viewTitle}`}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    {searchQuery.trim()
                      ? 'Try a different keyword or clear your search filter.'
                      : 'Add a task above and it will synchronize automatically across all your linked devices.'}
                  </p>
                  {!searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => composerInputRef.current?.focus()}
                      className="mt-4 px-4 py-2 text-xs sm:text-sm font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Add First Task
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  {filteredTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      onToggle={toggleTask}
                      onUpdate={updateTask}
                      onDelete={deleteTask}
                    />
                  ))}
                </div>
              )}
            </div>

            {completedInViewCount > 0 && (
              <div className="mt-4 flex items-center justify-end">
                <button
                  type="button"
                  onClick={clearCompleted}
                  className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors px-2 py-1"
                >
                  Clear {completedInViewCount} completed {completedInViewCount === 1 ? 'task' : 'tasks'}
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      <SyncDevicesModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        spaceId={spaceId}
        devices={devices}
        currentClientId={currentClientId}
        tasks={tasks}
        onSwitchSpace={switchSpace}
        onCreateNewSpace={createNewSpace}
        onImportTasks={importTasks}
      />
    </div>
  );
}
