import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { TaskListId, TaskPriority } from '../types/todo';
import { TASK_LISTS } from '../types/todo';
import { getTodayIso, getTomorrowIso } from '../utils/device';

interface TaskComposerProps {
  defaultList: TaskListId;
  defaultDueDate: string | null;
  onAddTask: (input: {
    title: string;
    notes?: string;
    list: TaskListId;
    priority: TaskPriority;
    dueDate: string | null;
  }) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function TaskComposer({
  defaultList,
  defaultDueDate,
  onAddTask,
  inputRef,
}: TaskComposerProps) {
  const [title, setTitle] = useState('');
  const [list, setList] = useState<TaskListId>(defaultList);
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [dueDate, setDueDate] = useState<string>(defaultDueDate ?? '');
  const [showOptions, setShowOptions] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    onAddTask({
      title: trimmed,
      list,
      priority,
      dueDate: dueDate || null,
    });

    setTitle('');
    setPriority('normal');
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 sm:p-4 transition-colors focus-within:border-blue-400 dark:focus-within:border-blue-500"
    >
      <div className="flex items-center gap-3">
        <Plus className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setShowOptions(true)}
          maxLength={240}
          placeholder="Add a task and press Enter..."
          aria-label="New task title"
          className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!title.trim()}
          className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Add Task
        </button>
      </div>

      {(showOptions || title.trim().length > 0) && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span>List</span>
            <select
              value={list}
              onChange={(e) => setList(e.target.value as TaskListId)}
              aria-label="Task list"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-blue-500"
            >
              {TASK_LISTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span>Priority</span>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              aria-label="Task priority"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-blue-500"
            >
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="low">Low</option>
            </select>
          </label>

          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span>Due</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              aria-label="Due date"
              className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1.5 text-slate-800 dark:text-slate-100 font-mono text-xs focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setDueDate(getTodayIso())}
              className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDueDate(getTomorrowIso())}
              className="px-2 py-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
            >
              Tomorrow
            </button>
            {dueDate && (
              <button
                type="button"
                onClick={() => setDueDate('')}
                className="px-2 py-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-md transition-colors whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
