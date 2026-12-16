import { zodResolver } from '@hookform/resolvers/zod';
import { type RegisterRequest, registerRequestSchema } from '@kavo/shared';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';

import { AuthLayout } from '../../components/domain/AuthLayout';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { authApi } from '../../features/auth/api';
import { applyApiError } from '../../features/auth/formErrors';
import { PasswordChecklist } from '../../features/auth/PasswordChecklist';
import { useSession } from '../../features/auth/sessionContext';

export function RegisterPage() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof registerRequestSchema>, unknown, RegisterRequest>({
    resolver: zodResolver(registerRequestSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });
  const password = useWatch({ control, name: 'password' });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await authApi.register(values);
      // A new account has no uploads yet: sign straight in and start onboarding.
      const { accessToken } = await authApi.login(values);
      await signIn(accessToken);
      navigate('/onboarding/welcome', { replace: true });
    } catch (err) {
      setFormError(applyApiError(err, setError, ['email', 'password']));
    }
  });

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Free, quick, and no bank login needed."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-kavo-blue-ink hover:underline">
            Sign in
          </Link>
        </>
      }
    >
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
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          hint={<PasswordChecklist value={password ?? ''} />}
          {...register('password')}
        />
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}
