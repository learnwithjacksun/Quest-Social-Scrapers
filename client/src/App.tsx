import { lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth } from '@/components/require-auth'
import { NotFoundPage } from '@/pages/not-found-page'
import { RootLayout } from '@/routes/root-layout'

// each page is its own chunk, loaded when opened
const Landing = lazy(() => import('@/pages/landing/landing-page'))
const SignIn = lazy(() => import('@/pages/signin/signin-page'))
const Dashboard = lazy(() => import('@/pages/dashboard/dashboard-page'))
const Developers = lazy(() => import('@/pages/developers/developers-page'))
const Playground = lazy(() => import('@/pages/playground/playground-page'))
const Download = lazy(() => import('@/pages/download/download-page'))
const Docs = lazy(() => import('@/pages/docs/docs-page'))
const Pricing = lazy(() => import('@/pages/pricing/pricing-page'))

export default function App() {
  return (
    <Routes>
      <Route element={<RootLayout />}>
        <Route index element={<Landing />} />
        <Route path="signin" element={<SignIn />} />
        <Route path="docs/:section?" element={<Docs />} />
        <Route path="pricing" element={<Pricing />} />
        <Route element={<RequireAuth />}>
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="developers" element={<Developers />} />
          <Route path="play/:platform?/:action?" element={<Playground />} />
          <Route path="download" element={<Download />} />
        </Route>
        <Route path="account" element={<Navigate to="/developers" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
