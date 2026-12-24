import { lazy, Suspense } from 'react';
import { Navigate, Outlet, type RouteObject } from 'react-router';

import { AppLayout } from '../components/domain/AppLayout';
import { FullPageSpinner } from '../components/ui/FullPageSpinner';
import { ToastProvider } from '../components/ui/Toast';
import { RequireOnboarded, RequireOnboarding, RequireSignedOut } from '../features/auth/guards';
import { SessionProvider } from '../features/auth/session';
import { ForgotPasswordPage } from '../pages/auth/ForgotPasswordPage';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { ResetPasswordPage } from '../pages/auth/ResetPasswordPage';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import {
  BudgetsPage,
  DashboardPage,
  OnboardingConfirmPage,
  OnboardingUploadPage,
  PrivacyPage,
  RemindersPage,
  SettingsPage,
  TransactionsPage,
  UploadsPage,
  WelcomePage,
} from './lazyPages';

/** Suspense boundary for a group of lazily loaded pages. */
const lazyOutlet = (
  <Suspense fallback={<FullPageSpinner />}>
    <Outlet />
  </Suspense>
);

// Dev-only component gallery: the branch is removed from production builds.
const UiGalleryPage = import.meta.env.DEV
  ? lazy(() => import('../pages/dev/UiGalleryPage').then((m) => ({ default: m.UiGalleryPage })))
  : null;

/**
 * Route map (§8.1). Zones are filled in phase by phase: marketing, auth, the
 * onboarding steps and the app shell with dashboard, transactions, uploads, budgets, reminders, settings and privacy.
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
    // FE-1: a render error anywhere below shows a recoverable page, not a blank screen.
    errorElement: <RouteErrorPage />,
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
          {
            element: lazyOutlet,
            children: [
              { path: '/onboarding/welcome', element: <WelcomePage /> },
              { path: '/onboarding/upload', element: <OnboardingUploadPage /> },
              { path: '/onboarding/confirm', element: <OnboardingConfirmPage /> },
            ],
          },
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
              {
                // Inside the shell, so navigation stays usable when one page fails.
                element: lazyOutlet,
                errorElement: <RouteErrorPage inApp />,
                children: [
                  { path: 'dashboard', element: <DashboardPage /> },
                  { path: 'transactions', element: <TransactionsPage /> },
                  { path: 'uploads', element: <UploadsPage /> },
                  { path: 'budgets', element: <BudgetsPage /> },
                  { path: 'reminders', element: <RemindersPage /> },
                  { path: 'settings', element: <SettingsPage /> },
                  { path: 'privacy', element: <PrivacyPage /> },
                ],
              },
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
