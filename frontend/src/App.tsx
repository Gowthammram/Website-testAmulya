import { useEffect, useState } from 'react'
import { CursorEffect } from './components/CursorEffect'
import { Layout } from './components/Layout'
import { useRoute } from './hooks/useRoute'
import { AccountPage } from './pages/AccountPage'
import { ChatPage } from './pages/ChatPage'
import { ContactsPage } from './pages/ContactsPage'
import { Dashboard } from './pages/Dashboard'
import { EmergencyPage } from './pages/EmergencyPage'
import { Onboarding } from './pages/Onboarding'
import { SafetyPlanPage } from './pages/SafetyPlanPage'
import { SettingsPage } from './pages/SettingsPage'
import { TrackPage } from './pages/TrackPage'
import { VideoPage } from './pages/VideoPage'
import { api } from './services/api'
import { isOnboarded, setOnboarded } from './services/storage'
import type { AuthUser } from './types'

export default function App() {
  const route = useRoute()
  const [onboarded, setDone] = useState(isOnboarded())
  const [user, setUser] = useState<AuthUser | null>(null)

  useEffect(() => {
    api.authMe().then(setUser).catch(() => setUser(null))
  }, [])

  if (route === 'track') {
    return (
      <>
        <CursorEffect />
        <TrackPage />
      </>
    )
  }

  // New visitors see onboarding first, or anyone visiting #/welcome to review it.
  // Allow going directly to emergency or account sign-in without forcing onboarding.
  const showOnboarding =
    (!onboarded || route === 'welcome') && route !== 'emergency' && route !== 'account'

  return (
    <>
      <CursorEffect />
      {showOnboarding ? (
        <Onboarding
          onFinish={() => {
            setOnboarded()
            setDone(true)
            window.location.hash = '#/home'
          }}
          onSignIn={() => {
            setOnboarded()
            setDone(true)
            window.location.hash = '#/account'
          }}
        />
      ) : (
        <Layout route={route} user={user}>
          {route === 'home' && <Dashboard />}
          {route === 'chat' && <ChatPage />}
          {route === 'video' && <VideoPage />}
          {route === 'contacts' && <ContactsPage />}
          {route === 'plan' && <SafetyPlanPage />}
          {route === 'emergency' && <EmergencyPage />}
          {route === 'settings' && <SettingsPage user={user} />}
          {route === 'account' && <AccountPage user={user} onUserChange={setUser} />}
        </Layout>
      )}
    </>
  )
}
