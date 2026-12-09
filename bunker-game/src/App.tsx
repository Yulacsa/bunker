import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'

// Кожна сторінка — окремий файл: браузер вантажить тільки потрібну
const AuthPage = lazy(() => import('./pages/AuthPage'))
const HomePage = lazy(() => import('./pages/HomePage'))
const LobbyPage = lazy(() => import('./pages/LobbyPage'))
const GamePage = lazy(() => import('./pages/GamePage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
const JoinPage = lazy(() => import('./pages/JoinPage'))
const LegalPage = lazy(() => import('./pages/LegalPage'))

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--bg)' }} />}>
        <Routes>
          <Route path="/" element={<AuthPage />} />
          <Route path="/home" element={<HomePage />} />
          <Route path="/lobby" element={<LobbyPage />} />
          <Route path="/game" element={<GamePage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/join/:code" element={<JoinPage />} />
          <Route path="/legal/:doc" element={<LegalPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
