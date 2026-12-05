import { createBrowserRouter } from 'react-router'
import AppShell from '@/layout/AppShell'
import Overview from '@/pages/Overview'
import Segments from '@/pages/Segments'
import ChurnRisk from '@/pages/ChurnRisk'
import AtRisk from '@/pages/AtRisk'
import CustomerDetail from '@/pages/CustomerDetail'
import FeatureImpact from '@/pages/FeatureImpact'
import Recommendations from '@/pages/Recommendations'
import Approvals from '@/pages/Approvals'
import Actions from '@/pages/Actions'
import Pipeline from '@/pages/Pipeline'
import Results from '@/pages/Results'
import SettingsPage from '@/pages/Settings'
import NotFound from '@/pages/NotFound'

export const router = createBrowserRouter(
  [
    {
      path: '/',
      Component: AppShell,
      children: [
        { index: true, Component: Overview },
        { path: 'segments', Component: Segments },
        { path: 'churn-risk', Component: ChurnRisk },
        { path: 'at-risk', Component: AtRisk },
        { path: 'customers/:id', Component: CustomerDetail },
        { path: 'accounts/:id', Component: CustomerDetail },
        { path: 'feature-impact', Component: FeatureImpact },
        { path: 'recommendations', Component: Recommendations },
        { path: 'approvals', Component: Approvals },
        { path: 'actions', Component: Actions },
        { path: 'pipeline', Component: Pipeline },
        { path: 'results', Component: Results },
        { path: 'settings', Component: SettingsPage },
        { path: '*', Component: NotFound },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
)
