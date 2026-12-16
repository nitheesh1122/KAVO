import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';

import { OnboardingLayout } from '../../components/domain/OnboardingLayout';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { UploadFlow } from '../../features/uploads/UploadFlow';

/** Onboarding step 2: the first statement. The batch id lives in the URL so a reload resumes. */
export function OnboardingUploadPage() {
  const [params, setParams] = useSearchParams();
  const batchId = params.get('batch');

  return (
    <OnboardingLayout step={1}>
      <h1 className="text-xl font-extrabold text-kavo-navy">Upload your first statement</h1>
      <p className="mt-1 text-sm text-kavo-gray">
        In your bank’s app or website, download a statement as a CSV file, then add it here.
      </p>
      <div className="mt-6">
        <UploadFlow
          batchId={batchId}
          onBatchChange={(id) => setParams(id ? { batch: id } : {})}
          doneActions={(batch) => (
            <Link
              to={`/onboarding/confirm?batch=${encodeURIComponent(batch.id)}`}
              className={buttonClasses('primary')}
            >
              See what we found
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          )}
        />
      </div>
    </OnboardingLayout>
  );
}
