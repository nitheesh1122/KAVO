import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordRequestSchema } from '@kavo/shared';
import { EyeOff, KeyRound, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router';
import { z } from 'zod';

import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { IconBubble } from '../../components/ui/IconBubble';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { useChangePassword, useDeleteAccount, useUpdatePrefs } from '../../features/account/api';
import { useSession } from '../../features/auth/sessionContext';
import { applyApiError } from '../../features/auth/formErrors';
import { PasswordChecklist } from '../../features/auth/PasswordChecklist';
import { cn } from '../../lib/cn';

const DELETE_WORD = 'DELETE';

function Panel({
  icon,
  title,
  children,
  danger = false,
}: {
  icon: typeof KeyRound;
  title: string;
  children: ReactNode;
  danger?: boolean;
}) {
  return (
    <section
      className={cn(
        'rounded-card border bg-white p-5 shadow-sm sm:p-6',
        danger ? 'border-kavo-coral/40' : 'border-kavo-border',
      )}
    >
      <div className="flex items-center gap-3">
        <IconBubble icon={icon} tone={danger ? 'coral' : 'navy'} size="sm" />
        <h2 className="text-base font-bold text-kavo-navy">{title}</h2>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

const passwordForm = changePasswordRequestSchema
  .and(z.object({ confirm: z.string() }))
  .refine((v) => v.newPassword === v.confirm, {
    path: ['confirm'],
    message: 'The passwords don’t match',
  });
type PasswordForm = z.input<typeof passwordForm>;

function ChangePasswordForm() {
  const change = useChangePassword();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<PasswordForm>({
    resolver: zodResolver(passwordForm),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const newPassword = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(async ({ currentPassword, newPassword: next }) => {
    setFormError(null);
    try {
      await change.mutateAsync({ currentPassword, newPassword: next });
      reset();
      toast({
        tone: 'success',
        title: 'Password changed',
        body: 'Other devices have been signed out.',
      });
    } catch (err) {
      setFormError(applyApiError(err, setError, ['currentPassword', 'newPassword']));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...register('currentPassword')}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        error={errors.newPassword?.message}
        hint={<PasswordChecklist value={newPassword} />}
        {...register('newPassword')}
      />
      <TextField
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...register('confirm')}
      />
      <p className="text-sm text-kavo-gray">
        Changing it signs you out everywhere else. You stay signed in here.
      </p>
      <Button type="submit" loading={isSubmitting}>
        Change password
      </Button>
    </form>
  );
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const remove = useDeleteAccount();
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const formId = useId();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const wordOk = typed.trim() === DELETE_WORD;
    setError(wordOk ? undefined : `Type ${DELETE_WORD} to confirm`);
    setPasswordError(password ? undefined : 'Enter your password');
    if (!wordOk || !password) return;
    remove.mutate({ currentPassword: password });
  };

  return (
    <Modal
      title="Delete your account?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep my account
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={remove.isPending}>
            Delete everything
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <p className="text-sm text-kavo-ink">
          This permanently removes your account and everything in it: transactions, uploads,
          budgets, reminders and review history. It can’t be undone.
        </p>
        <TextField
          label={`Type ${DELETE_WORD} to confirm`}
          autoComplete="off"
          value={typed}
          error={error}
          data-autofocus
          onChange={(event) => setTyped(event.target.value)}
        />
        <TextField
          label="Your password"
          type="password"
          autoComplete="current-password"
          value={password}
          error={passwordError}
          onChange={(event) => setPassword(event.target.value)}
        />
        {remove.isError && (
          <Alert tone="error" title="We couldn’t delete your account">
            {remove.error.message}
          </Alert>
        )}
      </form>
    </Modal>
  );
}

/** §8.2 Settings: email (read-only), hide amounts, password, privacy, delete account. */
export function SettingsPage() {
  const { me } = useSession();
  const prefs = useUpdatePrefs();
  const [deleting, setDeleting] = useState(false);
  const hidden = me?.prefs.hideAmounts ?? false;

  return (
    <section className="max-w-2xl">
      <h1 className="text-xl font-extrabold text-kavo-navy">Settings</h1>
      <p className="mt-1 text-sm text-kavo-gray">Your account, display and privacy.</p>

      <div className="mt-6 space-y-5">
        <Panel icon={UserRound} title="Account">
          <p className="text-sm text-kavo-gray">Email</p>
          <p className="break-all text-base font-semibold text-kavo-ink">{me?.email}</p>
        </Panel>

        <Panel icon={EyeOff} title="Display">
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <span>
              <span className="block text-sm font-semibold text-kavo-ink">Hide amounts</span>
              <span className="block text-sm text-kavo-gray">
                Show ₹ •••• instead of figures everywhere — handy in public.
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              // Uncontrolled so it flips the instant it is clicked; the key resyncs it
              // with the saved preference whenever that changes.
              key={String(hidden)}
              defaultChecked={hidden}
              disabled={prefs.isPending}
              onChange={(event) => prefs.mutate({ hideAmounts: event.target.checked })}
              className="mt-1 h-5 w-5 shrink-0 accent-kavo-emerald-ink"
            />
          </label>
          {prefs.isError && (
            <p role="alert" className="mt-2 text-sm font-semibold text-kavo-coral-ink">
              {prefs.error.message}
            </p>
          )}
        </Panel>

        <Panel icon={KeyRound} title="Password">
          <ChangePasswordForm />
        </Panel>

        <Panel icon={ShieldCheck} title="Privacy">
          <p className="text-sm text-kavo-gray">
            Exactly what is sent to sort your transactions, what never leaves Kavo and how long
            anything is kept.
          </p>
          <Link to="/app/privacy" className={buttonClasses('secondary', 'md', 'mt-3')}>
            Read the privacy details
          </Link>
        </Panel>

        <Panel icon={Trash2} title="Delete account" danger>
          <p className="text-sm text-kavo-gray">
            Remove your account and all of its data from Kavo for good.
          </p>
          <Button variant="danger" className="mt-3" onClick={() => setDeleting(true)}>
            Delete my account
          </Button>
        </Panel>
      </div>

      {deleting && <DeleteAccountDialog onClose={() => setDeleting(false)} />}
    </section>
  );
}
