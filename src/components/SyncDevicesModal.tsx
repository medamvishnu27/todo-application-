import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Copy, Download, Laptop, Smartphone, Tablet, Upload, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { ConnectedDevice, TodoItem } from '../types/todo';
import { parseSpaceIdInput } from '../utils/device';

interface SyncDevicesModalProps {
  isOpen: boolean;
  onClose: () => void;
  spaceId: string;
  devices: ConnectedDevice[];
  currentClientId: string;
  tasks: TodoItem[];
  onSwitchSpace: (nextSpaceId: string) => boolean;
  onCreateNewSpace: () => string;
  onImportTasks: (tasks: TodoItem[]) => void;
}

export function SyncDevicesModal({
  isOpen,
  onClose,
  spaceId,
  devices,
  currentClientId,
  tasks,
  onSwitchSpace,
  onCreateNewSpace,
  onImportTasks,
}: SyncDevicesModalProps) {
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const syncUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?space=${encodeURIComponent(spaceId)}`
      : `/?space=${spaceId}`;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const copyValue = async (value: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      // Fallback ignored if clipboard unavailable
    }
  };

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseSpaceIdInput(joinInput);
    if (!parsed) {
      setJoinError('Enter a valid sync code (6-64 letters, numbers, dashes, or underscores) or sync URL.');
      return;
    }
    setJoinError(null);
    onSwitchSpace(parsed);
    setJoinInput('');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ spaceId, exportedAt: Date.now(), tasks }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clearlist-${spaceId}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { tasks?: unknown[] } | unknown[];
      const rawList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.tasks)
        ? parsed.tasks
        : [];
      const validLists = new Set(['inbox', 'work', 'personal', 'errands']);
      const validPriorities = new Set(['low', 'normal', 'high']);
      const now = Date.now();
      const sanitized: TodoItem[] = [];
      for (const entry of rawList) {
        if (!entry || typeof entry !== 'object') continue;
        const item = entry as Record<string, unknown>;
        const title = typeof item.title === 'string' ? item.title.trim().slice(0, 240) : '';
        if (!title) continue;
        const id =
          typeof item.id === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(item.id)
            ? item.id
            : `tsk_${Math.random().toString(36).slice(2, 12)}`;
        sanitized.push({
          id,
          title,
          notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 1000) : '',
          completed: Boolean(item.completed),
          list: validLists.has(String(item.list)) ? (item.list as TodoItem['list']) : 'inbox',
          priority: validPriorities.has(String(item.priority))
            ? (item.priority as TodoItem['priority'])
            : 'normal',
          dueDate:
            typeof item.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate)
              ? item.dueDate
              : null,
          createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : now,
          updatedAt: typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) ? item.updatedAt : now,
          order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : now,
        });
      }
      if (sanitized.length === 0) {
        setImportMessage('No valid tasks found in the selected file.');
      } else {
        onImportTasks(sanitized);
        setImportMessage(`Merged ${sanitized.length} task${sanitized.length === 1 ? '' : 's'} into this workspace.`);
      }
    } catch {
      setImportMessage('Could not read file. Select a valid Clearlist JSON export.');
    } finally {
      e.target.value = '';
    }
  };

  const renderDeviceIcon = (platform: ConnectedDevice['platform']) => {
    if (platform === 'mobile') return <Smartphone className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />;
    if (platform === 'tablet') return <Tablet className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />;
    return <Laptop className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 dark:bg-slate-950/70 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="sync-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Sync Across Devices
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync dialog"
            className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* QR Code & Direct Link (QR keeps crisp white backing for reliable camera scanning) */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="p-3 bg-white border border-slate-200 rounded-xl shrink-0">
              <QRCodeSVG value={syncUrl} size={116} level="M" />
            </div>
            <div className="flex-1 min-w-0 space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Open on mobile, tablet, or desktop
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Scan the QR code or share this sync link to keep your tasks updated in real time across platforms.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <code className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200">
                  {spaceId}
                </code>
                <button
                  type="button"
                  onClick={() => copyValue(spaceId, 'code')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copiedType === 'code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  )}
                  <span>{copiedType === 'code' ? 'Copied code' : 'Copy code'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyValue(syncUrl, 'link')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  {copiedType === 'link' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedType === 'link' ? 'Copied link' : 'Copy sync link'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Connected Devices */}
          <div className="pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connected devices
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {devices.length} online
              </span>
            </div>
            {devices.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Connecting to real-time sync server... Changes made offline will sync automatically.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {devices.map((device) => {
                  const isSelf = device.clientId === currentClientId;
                  return (
                    <li
                      key={device.clientId}
                      className="flex items-center justify-between px-3.5 py-2.5 text-xs bg-white dark:bg-slate-900"
                    >
                      <span className="flex items-center gap-2.5 text-slate-800 dark:text-slate-200 font-medium">
                        {renderDeviceIcon(device.platform)}
                        <span>{device.label}</span>
                        {isSelf && (
                          <span className="text-slate-400 dark:text-slate-500 font-normal">
                            (This device)
                          </span>
                        )}
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        Connected
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Switch / Join Sync Space */}
          <div className="pb-6 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Switch or join another workspace
            </h3>
            <form onSubmit={handleJoinSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={joinInput}
                onChange={(e) => {
                  setJoinInput(e.target.value);
                  setJoinError(null);
                }}
                placeholder="Paste sync code or link..."
                aria-label="Sync code or link"
                className="flex-1 min-w-0 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Join Space
              </button>
              <button
                type="button"
                onClick={() => {
                  onCreateNewSpace();
                  setJoinError(null);
                }}
                className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                New Space
              </button>
            </form>
            {joinError && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{joinError}</p>}
          </div>

          {/* Portable Backup */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Portable backup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Export or merge tasks via JSON file
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Import JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>
          </div>
          {importMessage && (
            <p className="text-xs text-blue-700 dark:text-blue-400 font-medium">{importMessage}</p>
          )}
        </div>
      </div>
    </div>
  );
}
