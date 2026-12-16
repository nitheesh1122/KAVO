import { zodResolver } from '@hookform/resolvers/zod';
import { type ForgotPasswordRequest, forgotPasswordRequestSchema } from '@kavo/shared';
import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import type { z } from 'zod';

import { AuthLayout } from '../../components/domain/AuthLayout';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { IconBubble } from '../../components/ui/IconBubble';
import { TextField } from '../../components/ui/TextField';
import { authApi } from '../../features/auth/api';
import { applyApiError } from '../../features/auth/formErrors';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof forgotPasswordRequestSchema>, unknown, ForgotPasswordRequest>({
    resolver: zodResolver(forgotPasswordRequestSchema),
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await authApi.forgotPassword(values);
      setSent(true);
    } catch (err) {
      setFormError(applyApiError(err, setError, ['email']));
    }
  });

  return (
    <AuthLayout
      title={sent ? 'Check your inbox' : 'Forgot your password?'}
      subtitle={sent ? undefined : "No worries — we'll email you a link to choose a new one."}
      footer={
        <Link to="/login" className="font-semibold text-kavo-blue-ink hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        // Identical for every address: the API never reveals whether an account exists.
        <div role="status" className="flex flex-col items-center text-center animate-fade-up">
          <IconBubble icon={MailCheck} size="lg" />
          <p className="mt-4 text-base text-kavo-ink">
            If an account exists for that email, a reset link is on its way.
          </p>
          <p className="mt-1 text-sm text-kavo-gray">
            The link works once and expires in 30 minutes.
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {formError && <Alert tone="error">{formError}</Alert>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={errors.email?.message}
            {...register('email')}
          />
          <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
