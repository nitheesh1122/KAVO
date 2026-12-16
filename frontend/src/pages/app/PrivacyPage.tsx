import { PrivacyNotice } from '../../components/domain/PrivacyNotice';
import { Card } from '../../components/ui/Card';

export function PrivacyPage() {
  return (
    <section className="max-w-3xl">
      <h1 className="text-xl font-extrabold text-kavo-navy">Privacy</h1>
      <p className="mt-1 text-base text-kavo-gray">
        Exactly what happens to your data, in plain words.
      </p>
      <Card className="mt-6">
        <PrivacyNotice />
      </Card>
    </section>
  );
}
