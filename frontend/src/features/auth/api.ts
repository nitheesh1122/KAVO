import type {
  ForgotPasswordRequest,
  LoginRequest,
  LoginResponse,
  MeResponse,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
} from '@kavo/shared';

import { apiRequest } from '../../lib/api';

export const authApi = {
  register: (body: RegisterRequest) =>
    apiRequest<RegisterResponse>('/auth/register', { method: 'POST', body }),
  login: (body: LoginRequest) =>
    apiRequest<LoginResponse>('/auth/login', { method: 'POST', body, retryOnAuth: false }),
  logout: () => apiRequest<undefined>('/auth/logout', { method: 'POST', retryOnAuth: false }),
  forgotPassword: (body: ForgotPasswordRequest) =>
    apiRequest<{ accepted: true }>('/auth/forgot-password', { method: 'POST', body }),
  resetPassword: (body: ResetPasswordRequest) =>
    apiRequest<undefined>('/auth/reset-password', { method: 'POST', body }),
  me: () => apiRequest<MeResponse>('/auth/me'),
};

export const meQueryKey = ['auth', 'me'] as const;
