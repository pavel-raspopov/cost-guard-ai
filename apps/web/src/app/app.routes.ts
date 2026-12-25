import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { DashboardLayout } from './dashboard/layout';
import { Overview } from './dashboard/overview';
import { Placeholder } from './dashboard/placeholder';
import { SettingsPage } from './dashboard/settings';
import { Landing } from './pages/landing';
import { LoginPage } from './pages/login';
import { TodayPage } from './telegram/pages/today';
import { TelegramShell } from './telegram/shell';

export const routes: Routes = [
  { path: '', component: Landing, title: 'CostGuard AI — The Precise Ledger' },
  { path: 'login', component: LoginPage, title: 'Sign in — CostGuard AI' },
  {
    path: 'dashboard',
    component: DashboardLayout,
    canActivate: [authGuard],
    children: [
      { path: '', component: Overview, title: 'Overview — CostGuard AI' },
      {
        path: 'usage',
        loadComponent: () => import('./dashboard/usage').then((m) => m.UsagePage),
        title: 'Usage — CostGuard AI',
      },
      {
        path: 'subscriptions',
        loadComponent: () => import('./dashboard/subscriptions').then((m) => m.SubscriptionsPage),
        title: 'Subscriptions — CostGuard AI',
      },
      {
        path: 'budgets',
        loadComponent: () => import('./dashboard/budgets').then((m) => m.BudgetsPage),
        title: 'Budgets — CostGuard AI',
      },
      {
        path: 'settings',
        component: SettingsPage,
        title: 'Settings — CostGuard AI',
      },
    ],
  },
  {
    path: 'telegram',
    component: TelegramShell,
    children: [
      { path: '', component: TodayPage, title: 'Today — CostGuard AI' },
      {
        path: 'budgets',
        component: Placeholder,
        title: 'Budgets — CostGuard AI',
        data: { phase: 'Phase 4' },
      },
      {
        path: 'settings',
        component: Placeholder,
        title: 'Settings — CostGuard AI',
        data: { phase: 'Phase 2' },
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
