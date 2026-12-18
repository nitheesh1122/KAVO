import { STATEMENT_TEMPLATE } from '@kavo/shared';
import { Download } from 'lucide-react';

/** Fallback for bank files Kavo doesn't recognise: the fixed Kavo template (A21). */
export function TemplateHelp() {
  return (
    <div className="rounded-input bg-kavo-bg px-4 py-3 text-sm text-kavo-gray">
      <p>
        <span className="font-semibold text-kavo-ink">Bank file not recognised?</span> Copy your
        rows into the Kavo template and upload that instead. It is read straight away, with no
        questions.
      </p>
      <ul className="mt-2 list-disc space-y-0.5 pl-5">
        {STATEMENT_TEMPLATE.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <a
        href={`/${STATEMENT_TEMPLATE.fileName}`}
        download
        className="mt-2 inline-flex items-center gap-1.5 font-semibold text-kavo-blue-ink hover:underline"
      >
        <Download aria-hidden="true" className="h-4 w-4" />
        Download the template (CSV)
      </a>
    </div>
  );
}
