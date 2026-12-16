import { zodResolver } from '@hookform/resolvers/zod';
import { type LoginRequest, loginRequestSchema } from '@kavo/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import type { z } from 'zod';

import { AuthLayout } from '../../components/domain/AuthLayout';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { authApi } from '../../features/auth/api';
import { applyApiError } from '../../features/auth/formErrors';
import { useSession } from '../../features/auth/sessionContext';

interface LocationState {
  from?: string;
  notice?: string;
}

export function LoginPage() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const state = (useLocation().state ?? {}) as LocationState;
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof loginRequestSchema>, unknown, LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { accessToken, hasUploads } = await authApi.login(values);
      await signIn(accessToken);
      // §8.1: hasUploads ? dashboard : onboarding (the guards settle anything finer).
      navigate(state.from ?? (hasUploads ? '/app/dashboard' : '/onboarding/welcome'), {
        replace: true,
      });
    } catch (err) {
      setFormError(applyApiError(err, setError, ['email', 'password']));
    }
  });

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back! Good to see you again."
      footer={
        <>
          New to Kavo?{' '}
          <Link to="/register" className="font-semibold text-kavo-blue-ink hover:underline">
            Create a free account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {state.notice && <Alert tone="success">{state.notice}</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={errors.email?.message}
          {...register('email')}
        />
        <div>
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <div className="mt-2 text-right">
            <Link
              to="/forgot-password"
              className="text-sm font-semibold text-kavo-blue-ink hover:underline"
            >
              Forgot your password?
            </Link>
          </div>
        </div>
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
