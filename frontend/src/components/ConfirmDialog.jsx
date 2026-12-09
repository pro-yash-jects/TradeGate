import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible native modal dialog using <dialog>.showModal(), closedby="any"
 * with pointer-outside fallback for browsers lacking HTMLDialogElement.closedBy.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'emerald', // 'emerald' | 'red'
  destructive = false,
  noteLabel = '',
  notePlaceholder = '',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const noteId = useId();
  const [note, setNote] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onPointerDown = (e) => {
      pressedOutside = outside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && outside(e)) {
        dialog.close('cancel');
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const action = dialog.returnValue;
    const submittedNote = note.trim();
    dialog.returnValue = '';
    setNote('');
    if (action === 'confirm') {
      onConfirm?.(submittedNote);
    } else {
      onCancel?.();
    }
  };

  const confirmClasses =
    tone === 'red' || destructive
      ? 'bg-red-600 hover:bg-red-500 text-white'
      : 'bg-emerald-600 hover:bg-emerald-500 text-white';

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={handleClose}
      className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-slate-900 dark:text-slate-100 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-4 mb-3">
        <h1 id={titleId} className="text-lg font-semibold text-slate-900 dark:text-white">
          {title}
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close('cancel')}
          aria-label="Close dialog"
          className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {description && (
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
          {description}
        </p>
      )}

      <form method="dialog" className="space-y-4">
        {noteLabel && (
          <div>
            <label
              htmlFor={noteId}
              className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
            >
              {noteLabel}
            </label>
            <input
              id={noteId}
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={notePlaceholder}
              maxLength={250}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="submit"
            value="cancel"
            autoFocus={destructive}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            value="confirm"
            autoFocus={!destructive && !noteLabel}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${confirmClasses}`}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
