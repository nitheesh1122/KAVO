import { FileUp } from 'lucide-react';
import { type DragEvent, useId, useState } from 'react';

import { cn } from '../../lib/cn';
import { IconBubble } from '../ui/IconBubble';

export const MAX_UPLOAD_MB = 5;
const MAX_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

/**
 * Pick or drop one `.csv` (≤5 MB, §8.2). The checks here are only for quick
 * feedback; the server validates every file again.
 */
export function UploadDropzone({
  onFile,
  disabled = false,
}: {
  onFile: (file: File) => void;
  disabled?: boolean;
}) {
  const inputId = useId();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = (file: File | undefined) => {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      setError('Choose a .csv file. Most banks offer “Download as CSV” on the statement page.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(`That file is larger than ${MAX_UPLOAD_MB} MB. Try a shorter date range.`);
      return;
    }
    setError(null);
    onFile(file);
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!disabled) take(event.dataTransfer.files[0]);
  };

  return (
    <div>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors focus-within:ring-4 focus-within:ring-kavo-blue/20',
          dragging
            ? 'border-kavo-emerald-ink bg-kavo-emerald-tint'
            : 'border-slate-300 bg-white hover:border-kavo-blue-ink hover:bg-kavo-blue-tint/40',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <IconBubble icon={FileUp} tone="blue" size="lg" />
        <span className="mt-4 text-base font-bold text-kavo-navy">
          {dragging ? 'Drop it here' : 'Choose a bank statement'}
        </span>
        <span className="mt-1 text-sm text-kavo-gray">
          Drag a file here or tap to browse · CSV only, up to {MAX_UPLOAD_MB} MB
        </span>
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          disabled={disabled}
          aria-label="Bank statement CSV file"
          className="sr-only"
          onChange={(event) => {
            take(event.target.files?.[0]);
            // Allow choosing the same file again after an error.
            event.target.value = '';
          }}
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-kavo-coral-ink">
          {error}
        </p>
      )}
    </div>
  );
}
