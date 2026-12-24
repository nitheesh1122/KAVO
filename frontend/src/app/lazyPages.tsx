import { lazy } from 'react';

/*
 * PERF-7: the public and auth pages stay in the entry chunk so the first paint
 * needs one request; the onboarding and signed-in pages (charts, tables,
 * upload wizard) load on demand.
 */
export const DashboardPage = lazy(() =>
  import('../pages/app/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
export const TransactionsPage = lazy(() =>
  import('../pages/app/TransactionsPage').then((m) => ({ default: m.TransactionsPage })),
);
export const UploadsPage = lazy(() =>
  import('../pages/app/UploadsPage').then((m) => ({ default: m.UploadsPage })),
);
export const BudgetsPage = lazy(() =>
  import('../pages/app/BudgetsPage').then((m) => ({ default: m.BudgetsPage })),
);
export const RemindersPage = lazy(() =>
  import('../pages/app/RemindersPage').then((m) => ({ default: m.RemindersPage })),
);
export const SettingsPage = lazy(() =>
  import('../pages/app/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
export const PrivacyPage = lazy(() =>
  import('../pages/app/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
export const WelcomePage = lazy(() =>
  import('../pages/onboarding/WelcomePage').then((m) => ({ default: m.WelcomePage })),
);
export const OnboardingUploadPage = lazy(() =>
  import('../pages/onboarding/UploadPage').then((m) => ({ default: m.OnboardingUploadPage })),
);
export const OnboardingConfirmPage = lazy(() =>
  import('../pages/onboarding/ConfirmPage').then((m) => ({ default: m.OnboardingConfirmPage })),
);
