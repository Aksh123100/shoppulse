import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { LayoutGroup, MotionConfig } from 'motion/react'
import TopBar from './components/TopBar'
import { ToastProvider } from './components/Toast'
import OpportunityFeed from './pages/OpportunityFeed'
import Customers from './pages/Customers'
import Campaigns from './pages/Campaigns'
import CampaignBuilder from './pages/CampaignBuilder'
import CampaignDetail from './pages/CampaignDetail'
import Replies from './pages/Replies'

export default function App() {
  return (
    <BrowserRouter>
      {/* "user" turns movement into plain fades for people who ask for reduced motion */}
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <div className="flex flex-col h-dvh overflow-hidden">
            <TopBar />
            <main className="flex-1 overflow-hidden flex flex-col min-w-0 min-h-0">
              {/* Lets an opportunity card grow into the campaign builder across routes */}
              <LayoutGroup>
                <Routes>
                  <Route path="/" element={<OpportunityFeed />} />
                  <Route path="/customers" element={<Customers />} />
                  <Route path="/campaigns" element={<Campaigns />} />
                  <Route path="/campaigns/new" element={<CampaignBuilder />} />
                  <Route path="/campaigns/:id" element={<CampaignDetail />} />
                  <Route path="/replies" element={<Replies />} />
                </Routes>
              </LayoutGroup>
            </main>
          </div>
        </ToastProvider>
      </MotionConfig>
    </BrowserRouter>
  )
}
