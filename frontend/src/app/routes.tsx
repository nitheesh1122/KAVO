import { lazy, Suspense } from 'react';
import { Navigate, Outlet, type RouteObject } from 'react-router';

import { AppLayout } from '../components/domain/AppLayout';
import { ToastProvider } from '../components/ui/Toast';
import { RequireOnboarded, RequireOnboarding, RequireSignedOut } from '../features/auth/guards';
import { SessionProvider } from '../features/auth/session';
import { DashboardPage } from '../pages/app/DashboardPage';
import { PrivacyPage } from '../pages/app/PrivacyPage';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { WelcomePage } from '../pages/onboarding/WelcomePage';

// Dev-only component gallery: the branch is removed from production builds.
const UiGalleryPage = import.meta.env.DEV
  ? lazy(() => import('../pages/dev/UiGalleryPage').then((m) => ({ default: m.UiGalleryPage })))
  : null;

/**
 * Route map (§8.1). Zones are filled in phase by phase; Phase A ships marketing,
 * auth, the first onboarding step and the app shell with dashboard + privacy.
 */
export const routes: RouteObject[] = [
  {
    element: (
      <ToastProvider>
        <SessionProvider>
          <Outlet />
        </SessionProvider>
      </ToastProvider>
    ),
    children: [
      { path: '/', element: <HomePage /> },
      // Reset links must work whether or not someone is signed in on this browser.
      { path: '/reset-password', element: <ResetPasswordPage /> },
      {
        element: <RequireSignedOut />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      {
        element: <RequireOnboarding />,
        children: [
          { path: '/onboarding', element: <Navigate to="/onboarding/welcome" replace /> },
          { path: '/onboarding/welcome', element: <WelcomePage /> },
        ],
      },
      {
        path: '/app',
        element: <RequireOnboarded />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { index: true, element: <Navigate to="/app/dashboard" replace /> },
              { path: 'dashboard', element: <DashboardPage /> },
              { path: 'privacy', element: <PrivacyPage /> },
            ],
          },
        ],
      },
      ...(UiGalleryPage
        ? [
            {
              path: '/dev/ui',
              element: (
                <Suspense fallback={null}>
                  <UiGalleryPage />
                </Suspense>
              ),
            },
          ]
        : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
