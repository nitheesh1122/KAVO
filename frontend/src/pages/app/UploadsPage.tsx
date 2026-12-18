import { Link, useSearchParams } from 'react-router';

import { UploadHistory } from '../../components/domain/UploadHistory';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { Card } from '../../components/ui/Card';
import { UploadFlow } from '../../features/uploads/UploadFlow';

/** §8.2 Upload screen: the upload flow on top, history below. `?batch=` selects one upload. */
export function UploadsPage() {
  const [params, setParams] = useSearchParams();
  const batchId = params.get('batch');
  const select = (id: string | null) => setParams(id ? { batch: id } : {});

  return (
    <section>
      <h1 className="text-xl font-extrabold text-kavo-navy">Uploads</h1>
      <p className="mt-1 text-sm text-kavo-gray">
        Add a CSV bank statement. Transactions you’ve already imported are skipped automatically.
      </p>

      <Card className="mt-6">
        <UploadFlow
          batchId={batchId}
          onBatchChange={select}
          doneActions={() => (
            <Link to="/app/transactions" className={buttonClasses('primary')}>
              View transactions
            </Link>
          )}
        />
      </Card>

      <h2 className="mt-10 text-lg font-bold text-kavo-navy">Upload history</h2>
      <div className="mt-3">
        <UploadHistory activeId={batchId} onOpen={select} />
      </div>
    </section>
  );
}
