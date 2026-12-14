import { useState } from 'react'
import { CursorEffect } from './components/CursorEffect'
import { Layout } from './components/Layout'
import { LogoIntro } from './components/LogoIntro'
import { useRoute } from './hooks/useRoute'
import { ChatPage } from './pages/ChatPage'
import { ContactsPage } from './pages/ContactsPage'
import { Dashboard } from './pages/Dashboard'
import { EmergencyPage } from './pages/EmergencyPage'
import { Onboarding } from './pages/Onboarding'
import { SafetyPlanPage } from './pages/SafetyPlanPage'
import { SettingsPage } from './pages/SettingsPage'
import { TrackPage } from './pages/TrackPage'
import { VideoPage } from './pages/VideoPage'
import { isOnboarded, setOnboarded } from './services/storage'

export default function App() {
  const route = useRoute()
  const [onboarded, setDone] = useState(isOnboarded())

  if (route === 'track') {
    return (
      <>
        <CursorEffect />
        <TrackPage />
      </>
    )
  }

  // New visitors see onboarding first, or anyone visiting #/welcome to review it.
  const showOnboarding = (!onboarded || route === 'welcome') && route !== 'emergency'

  return (
    <>
      <CursorEffect />
      <LogoIntro enabled={route !== 'emergency'} />
      {showOnboarding ? (
        <Onboarding
          onFinish={() => {
            setOnboarded()
            setDone(true)
            window.location.hash = '#/home'
          }}
        />
      ) : (
        <Layout route={route}>
          {route === 'home' && <Dashboard />}
          {route === 'chat' && <ChatPage />}
          {route === 'video' && <VideoPage />}
          {route === 'contacts' && <ContactsPage />}
          {route === 'plan' && <SafetyPlanPage />}
          {route === 'emergency' && <EmergencyPage />}
          {route === 'settings' && <SettingsPage />}
        </Layout>
      )}
    </>
  )
}
