import { useAcceptPrivacy } from '../../features/account/api';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { PrivacyNotice } from './PrivacyNotice';

/**
 * §8.2: shown before the first upload. Accepting records the notice version on
 * the account (DECISIONS.md A15); the server refuses uploads until then.
 */
export function PrivacyNoticeModal({
  onAccepted,
  onCancel,
}: {
  onAccepted: () => void;
  onCancel: () => void;
}) {
  const accept = useAcceptPrivacy();

  return (
    <Modal
      title="Before you upload"
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Not now
          </Button>
          <Button
            data-autofocus
            loading={accept.isPending}
            onClick={() => accept.mutate(undefined, { onSuccess: onAccepted })}
          >
            I understand, continue
          </Button>
        </>
      }
    >
      <PrivacyNotice />
      {accept.isError && (
        <div className="mt-5">
          <Alert tone="error" title="We couldn’t save that">
            {accept.error.message}
          </Alert>
        </div>
      )}
    </Modal>
  );
}
