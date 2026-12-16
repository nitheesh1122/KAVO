import { zodResolver } from '@hookform/resolvers/zod';
import { passwordSchema } from '@kavo/shared';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';

import { AuthLayout } from '../../components/domain/AuthLayout';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { authApi } from '../../features/auth/api';
import { applyApiError } from '../../features/auth/formErrors';
import { PasswordChecklist } from '../../features/auth/PasswordChecklist';

const formSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });
type FormValues = z.infer<typeof formSchema>;

/** The emailed link carries the token in the URL fragment (`#token=…`), never the query. */
function tokenFromHash(hash: string): string | null {
  return new URLSearchParams(hash.replace(/^#/, '')).get('token');
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const token = tokenFromHash(useLocation().hash);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    mode: 'onTouched',
    defaultValues: { password: '', confirm: '' },
  });
  const password = useWatch({ control, name: 'password' });

  const onSubmit = handleSubmit(async ({ password: newPassword }) => {
    if (!token) return;
    setFormError(null);
    try {
      await authApi.resetPassword({ token, password: newPassword });
      navigate('/login', {
        replace: true,
        state: { notice: 'Password updated — sign in with your new password.' },
      });
    } catch (err) {
      setFormError(applyApiError(err, setError, ['password']));
    }
  });

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Make it one you don't use anywhere else."
      footer={
        <Link to="/forgot-password" className="font-semibold text-kavo-blue-ink hover:underline">
          Request a new link
        </Link>
      }
    >
      {!token ? (
        <Alert tone="error" title="This reset link is incomplete">
          Open the link from your email again, or request a new one.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {formError && <Alert tone="error">{formError}</Alert>}
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            error={errors.password?.message}
            hint={<PasswordChecklist value={password} />}
            {...register('password')}
          />
          <TextField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            error={errors.confirm?.message}
            {...register('confirm')}
          />
          <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
            Update password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
