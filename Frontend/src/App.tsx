import { RouterProvider } from 'react-router'
import { AppStateProvider } from '@/state/AppState'
import { DemoStateProvider } from '@/state/DemoState'
import { router } from './routes'
import { useEffect } from 'react'
import { initializeDemoData } from '@/data/demoScenarios'

export default function App() {
  useEffect(() => {
    initializeDemoData()
  }, [])

  return (
    <DemoStateProvider>
      <AppStateProvider>
        <RouterProvider router={router} />
      </AppStateProvider>
    </DemoStateProvider>
  )
}
