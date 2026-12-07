import { useState, type FormEvent } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import type { TaskListId, TaskPriority, TodoItem } from '../types/todo';
import { TASK_LISTS } from '../types/todo';
import { formatDueDateLabel } from '../utils/device';

interface TaskRowProps {
  task: TodoItem;
  onToggle: (task: TodoItem) => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<TodoItem, 'title' | 'notes' | 'list' | 'priority' | 'dueDate'>>
  ) => void;
  onDelete: (id: string) => void;
}

const LIST_LABELS: Record<TaskListId, string> = {
  inbox: 'Inbox',
  work: 'Work',
  personal: 'Personal',
  errands: 'Errands',
};

export function TaskRow({ task, onToggle, onUpdate, onDelete }: TaskRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(task.title);
  const [draftNotes, setDraftNotes] = useState(task.notes);
  const [draftList, setDraftList] = useState<TaskListId>(task.list);
  const [draftPriority, setDraftPriority] = useState<TaskPriority>(task.priority);
  const [draftDueDate, setDraftDueDate] = useState<string>(task.dueDate ?? '');

  const startEditing = () => {
    setDraftTitle(task.title);
    setDraftNotes(task.notes);
    setDraftList(task.list);
    setDraftPriority(task.priority);
    setDraftDueDate(task.dueDate ?? '');
    setIsEditing(true);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    onUpdate(task.id, {
      title: trimmed,
      notes: draftNotes.trim(),
      list: draftList,
      priority: draftPriority,
      dueDate: draftDueDate || null,
    });
    setIsEditing(false);
  };

  const dueInfo = formatDueDateLabel(task.dueDate);

  if (isEditing) {
    return (
      <form
        onSubmit={handleSave}
        className="py-4 px-4 sm:px-5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800"
      >
        <div className="space-y-3">
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            maxLength={240}
            autoFocus
            aria-label="Edit task title"
            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
          />
          <textarea
            value={draftNotes}
            onChange={(e) => setDraftNotes(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="Optional notes..."
            aria-label="Edit task notes"
            className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={draftList}
                onChange={(e) => setDraftList(e.target.value as TaskListId)}
                aria-label="Edit list"
                className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-800 dark:text-slate-100 font-medium"
              >
                {TASK_LISTS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <select
                value={draftPriority}
                onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
                aria-label="Edit priority"
                className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-800 dark:text-slate-100 font-medium"
              >
                <option value="normal">Normal priority</option>
                <option value="high">High priority</option>
                <option value="low">Low priority</option>
              </select>
              <input
                type="date"
                value={draftDueDate}
                onChange={(e) => setDraftDueDate(e.target.value)}
                aria-label="Edit due date"
                className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md px-2.5 py-1.5 text-slate-800 dark:text-slate-100 font-mono"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!draftTitle.trim()}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="group flex items-start gap-2 sm:gap-3 px-2 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 last:border-b-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors duration-150">
      {/* 44px touch target checkbox */}
      <button
        type="button"
        onClick={() => onToggle(task)}
        aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`}
        aria-pressed={task.completed}
        className="w-10 h-10 -my-1 flex items-center justify-center shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        <span
          className={`w-5 h-5 rounded-full flex items-center justify-center border transition-all duration-150 ${
            task.completed
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 group-hover:border-blue-500 text-transparent'
          }`}
        >
          <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
        </span>
      </button>

      {/* Main text & clean unboxed metadata */}
      <div className="flex-1 min-w-0 pt-1">
        <button
          type="button"
          onClick={startEditing}
          className={`text-left w-full text-sm sm:text-[15px] leading-snug break-words focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded ${
            task.completed
              ? 'line-through text-slate-400 dark:text-slate-500'
              : 'text-slate-900 dark:text-slate-100 font-medium tracking-[0.005em]'
          }`}
        >
          {task.title}
        </button>

        {task.notes && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 break-words">
            {task.notes}
          </p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{LIST_LABELS[task.list]}</span>

          {task.priority === 'high' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 dark:text-amber-400 font-medium">High priority</span>
            </>
          )}
          {task.priority === 'low' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400 dark:text-slate-500">Low priority</span>
            </>
          )}

          {dueInfo && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={
                  dueInfo.isOverdue && !task.completed
                    ? 'text-red-600 dark:text-red-400 font-medium'
                    : dueInfo.isToday && !task.completed
                    ? 'text-blue-700 dark:text-blue-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {dueInfo.text}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Row actions */}
      <div className="flex items-center gap-1 shrink-0 pt-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity duration-150">
        <button
          type="button"
          onClick={startEditing}
          aria-label={`Edit "${task.title}"`}
          className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <Pencil className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task.id)}
          aria-label={`Delete "${task.title}"`}
          className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors focus-visible:outline-2 focus-visible:outline-red-600"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
