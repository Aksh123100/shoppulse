import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { agentChat, sendCampaign, getCampaigns } from '../lib/api'
import { formatRupees } from '../lib/utils'
import { markOpportunityActed } from '../lib/actedOpportunities'
import { STANDARD } from '../lib/motion'
import { motion } from 'motion/react'
import FormattedMessage from '../components/FormattedMessage'
import { useToast } from '../components/Toast'
import {
  ArrowLeft, Send, Sparkles, Bot, User, Zap, Loader, CheckCircle
} from 'lucide-react'

const SUGGESTED_PROMPTS = [
  "Win back customers who haven't ordered in 30+ days",
  "Reward our top loyal customers with an exclusive offer",
  "Re-engage churned customers with a discount",
  "Target high-value at-risk customers before they lapse",
]

// Detect if the agent's text response mentions a campaign was created.
// The agent says things like "Campaign 'Win-Back June' created with 43 messages."
// We parse the campaign name from that text, then look it up via the campaigns API.
function extractCampaignName(text) {
  // Matches: Campaign 'Foo Bar' created  OR  Campaign "Foo Bar" created
  const match = text.match(/[Cc]ampaign ['"](.+?)['"]\s+created/i)
  return match ? match[1] : null
}

export default function CampaignBuilder() {
  const location = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const opportunity = location.state?.opportunity

  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [campaignNameInput, setCampaignNameInput] = useState('')
  const [conversationHistory, setConversationHistory] = useState([])
  const [thinking, setThinking] = useState(false)

  // Campaign CTA state — populated by polling campaigns after detection
  const [detectedCampaign, setDetectedCampaign] = useState(null) // { id, name }
  const [sending, setSending] = useState(false)

  const sessionKey = 'shoppulse_chat_' + (location.state?.opportunity?.id || 'new')

  const WELCOME_MESSAGE = {
    role: 'assistant',
    content: "Hi! I'm your AI campaign assistant. Tell me who you want to reach and what you want to say — I'll handle the segmentation, personalization, and channel routing.\n\nTry: *\"Win back customers who haven't ordered in 30 days\"*",
  }

  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const hasFiredRef = useRef(false)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, thinking])

  // Welcome or auto-fire from opportunity — guarded by ref to survive StrictMode double-invoke
  useEffect(() => {
    if (hasFiredRef.current) return
    hasFiredRef.current = true

    // Restore from sessionStorage if available
    const saved = sessionStorage.getItem(sessionKey)
    if (saved) {
      try {
        const restored = JSON.parse(saved)
        setMessages(restored.messages)
        setConversationHistory(restored.conversationHistory)
        setDetectedCampaign(restored.detectedCampaign || null)
        setCampaignNameInput(restored.campaignNameInput || '')
        return
      } catch {
        sessionStorage.removeItem(sessionKey)
      }
    }

    if (opportunity) {
      const prompt = `${opportunity.title}. ${opportunity.subtitle}. Revenue at stake: ${formatRupees(opportunity.revenue_at_stake)} across ${opportunity.customer_count} customers. Help me build a campaign.`
      sendMessage(prompt)
    } else {
      setMessages([WELCOME_MESSAGE])
    }
  }, [])

  // Persist chat to sessionStorage on every change
  useEffect(() => {
    if (messages.length > 0) {
      sessionStorage.setItem(sessionKey, JSON.stringify({
        messages, conversationHistory, detectedCampaign, campaignNameInput,
      }))
    }
  }, [messages, conversationHistory, detectedCampaign, campaignNameInput])

  // After detecting a campaign name in the response text,
  // fetch the latest campaigns and find the matching one to get its ID.
  const lookupCampaignByName = async (name) => {
    try {
      const res = await getCampaigns()
      const campaigns = res.data || []
      // Find the most recent campaign whose name matches what the agent said
      const match = campaigns
        .filter(c => c.name === name)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
      if (match) {
        setDetectedCampaign({ id: match.id, name: match.name })
        if (opportunity?.id) markOpportunityActed(opportunity.id, match.id)
      }
    } catch (e) {
      console.error('Campaign lookup failed:', e)
      toast('The campaign was created, but it could not be loaded here. Find it in Campaigns under Drafts.', 'error')
    }
  }

  const isConfirmation = (text) => {
    const t = text.toLowerCase().trim()
    return ['yes', 'go ahead', 'create it', 'build it', 'confirm', 'do it', 'proceed'].some(k => t.includes(k))
  }

  const sendMessage = async (text) => {
    let userText = text || input.trim()
    if (!userText || thinking) return
    setInput('')

    // Append campaign name to confirmations so the agent uses it
    if (isConfirmation(userText) && campaignNameInput.trim()) {
      userText = `${userText}. Use campaign name: ${campaignNameInput.trim()}`
    }

    setMessages(prev => [...prev, { role: 'user', content: userText }])
    setThinking(true)

    try {
      const res = await agentChat({
        message: userText,
        conversation_history: conversationHistory,
      })

      const data = res.data
      // Update full conversation history for next turn
      setConversationHistory(data.conversation_history || [])

      const responseText = data.response || ''
      setMessages(prev => [...prev, { role: 'assistant', content: responseText }])

      // Detect campaign creation from response text
      const campaignName = extractCampaignName(responseText)
      if (campaignName && !detectedCampaign) {
        await lookupCampaignByName(campaignName)
      }

      // Auto-extract a quoted campaign name suggestion into the name field
      if (!campaignName && !detectedCampaign) {
        const suggested = responseText.match(/['"]([^'"]{5,60})['"]/)?.[1]
        if (suggested && !campaignNameInput) {
          setCampaignNameInput(suggested)
        }
      }
    } catch (err) {
      console.error('Agent error:', err)
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: "Sorry, I couldn't reach the AI backend. Make sure the backend is running and GROQ_API_KEY is set.",
        isError: true,
      }])
    }

    setThinking(false)
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const handleSendCampaign = async () => {
    if (!detectedCampaign) return
    setSending(true)
    try {
      await sendCampaign(detectedCampaign.id)
      navigate(`/campaigns/${detectedCampaign.id}`)
    } catch (e) {
      console.error(e)
      toast(e.response?.data?.detail || 'The campaign was not sent. Check your connection and try again.', 'error')
      setSending(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex-shrink-0 px-4 sm:px-8 py-5 border-b border-roast-700 flex flex-wrap items-center gap-4">
        <button onClick={() => navigate(-1)} aria-label="Back" className="btn-ghost p-2">
          <ArrowLeft size={16} />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-gilt" />
            <h1 className="section-title">AI Campaign Builder</h1>
            <button
              onClick={() => {
                sessionStorage.removeItem(sessionKey)
                setMessages([WELCOME_MESSAGE])
                setConversationHistory([])
                setDetectedCampaign(null)
                setCampaignNameInput('')
              }}
              className="btn-ghost text-xs py-1 px-2 ml-2"
            >
              Clear chat
            </button>
          </div>
          <p className="text-latte text-xs mt-0.5">
            Describe your intent — the agent segments, personalizes, and plans.
          </p>
        </div>

        {/* Send Now CTA — only visible once agent has created a campaign */}
        {detectedCampaign && (
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-xs text-latte">Campaign ready</p>
              <p className="text-sm font-medium text-cream truncate max-w-48">{detectedCampaign.name}</p>
            </div>
            <button
              onClick={handleSendCampaign}
              disabled={sending}
              className="btn-primary flex items-center gap-2 disabled:opacity-50"
            >
              <Zap size={14} />
              {sending ? 'Sending…' : 'Send Now'}
            </button>
          </div>
        )}
      </div>

      {/* Opportunity banner */}
      {opportunity && (
        <motion.div
          layoutId={`opportunity-${opportunity.id}`}
          transition={STANDARD}
          className="flex-shrink-0 mx-4 sm:mx-8 mt-4 rounded-xl border border-gilt/30 bg-roast-800 flex items-center gap-3 p-4"
        >
          {/* layout="position" keeps the text from stretching while the card changes size */}
          <motion.div layout="position" transition={STANDARD} className="flex-1 min-w-0">
            <p className="text-xs font-medium text-gilt">Acting on opportunity</p>
            <p className="text-cream font-medium text-sm truncate">{opportunity.title}</p>
          </motion.div>
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ ...STANDARD, delay: 0.25 }}
            className="text-gilt font-display font-bold text-sm flex-shrink-0">
            {formatRupees(opportunity.revenue_at_stake)} at stake
          </motion.p>
        </motion.div>
      )}

      {/* Chat messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-4 scrollbar-thin">
        {messages.map((msg, i) => (
          <ChatMessage key={i} msg={msg} />
        ))}

        {thinking && <ThinkingIndicator />}

        {/* Suggested prompts — only before any user message */}
        {messages.length === 1 && !opportunity && (
          <div className="space-y-2 mt-2">
            <p className="text-xs text-mocha font-medium">Try asking:</p>
            <div className="grid sm:grid-cols-2 gap-2">
              {SUGGESTED_PROMPTS.map((p, i) => (
                <button
                  key={i}
                  onClick={() => sendMessage(p)}
                  disabled={thinking}
                  className="text-left text-sm text-latte bg-roast-800 hover:bg-roast-700 border border-roast-700 hover:border-roast-500 rounded-lg px-4 py-3 transition-all disabled:opacity-40"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Inline campaign-ready card */}
        {detectedCampaign && (
          <div className="card border-emerald-800 bg-emerald-950/20 flex items-center gap-4">
            <CheckCircle size={20} className="text-emerald-400 flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-medium text-cream">
                Campaign ready: <span className="text-emerald-300">{detectedCampaign.name}</span>
              </p>
              <p className="text-xs text-latte mt-0.5">
                Messages personalized per customer. Hit "Send Now" to fire it.
              </p>
            </div>
            <button
              onClick={handleSendCampaign}
              disabled={sending}
              className="btn-primary flex-shrink-0 flex items-center gap-2 disabled:opacity-50"
            >
              <Zap size={13} />
              {sending ? 'Sending…' : 'Send Now'}
            </button>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 px-4 sm:px-8 pb-6 pt-3 border-t border-roast-700">
        <div className="flex gap-2 mb-2">
          <input
            type="text"
            value={campaignNameInput}
            onChange={e => setCampaignNameInput(e.target.value)}
            aria-label="Campaign name"
            placeholder="Campaign name (optional)"
            className="input text-sm flex-1"
            disabled={thinking || !!detectedCampaign}
          />
        </div>
        <div className="flex gap-3 items-end">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="e.g. 'Reach at-risk customers who spent over ₹1000 and haven't returned in 45 days'"
            rows={2}
            aria-label="Message to the campaign assistant"
            className="input flex-1 resize-none leading-relaxed"
            disabled={thinking}
          />
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || thinking}
            className="btn-primary flex-shrink-0 flex items-center gap-2 disabled:opacity-40 h-[52px] px-5"
          >
            {thinking ? <Loader size={15} className="animate-spin" /> : <Send size={15} />}
            {thinking ? 'Thinking…' : 'Send'}
          </button>
        </div>
        <p className="text-xs text-mocha mt-2">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  )
}

function ChatMessage({ msg }) {
  const isUser = msg.role === 'user'

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="flex items-start gap-2.5 max-w-xl">
          <div className="bg-gilt text-roast-900 rounded-2xl rounded-tr-sm px-4 py-3 text-sm font-medium">
            {msg.content}
          </div>
          <div className="w-7 h-7 rounded-full bg-roast-600 flex items-center justify-center flex-shrink-0 mt-0.5">
            <User size={13} className="text-roast-200" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-start gap-2.5 max-w-2xl">
      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${msg.isError ? 'bg-red-900' : 'bg-roast-700 border border-gilt/30'}`}>
        <Bot size={13} className={msg.isError ? 'text-red-300' : 'text-gilt'} />
      </div>
      <div className={`rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed ${msg.isError ? 'bg-red-950/40 text-red-300 border border-red-900' : 'bg-roast-800 text-roast-100'}`}>
        <FormattedMessage content={msg.content} />
      </div>
    </div>
  )
}

function ThinkingIndicator() {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-full bg-roast-700 border border-gilt/30 flex items-center justify-center flex-shrink-0">
        <Bot size={13} className="text-gilt" />
      </div>
      <div className="bg-roast-800 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2">
        <div className="flex gap-1">
          {[0, 150, 300].map(delay => (
            <span key={delay} className="w-1.5 h-1.5 rounded-full bg-gilt animate-bounce" style={{ animationDelay: `${delay}ms` }} />
          ))}
        </div>
        <span className="text-xs text-latte">Agent thinking…</span>
      </div>
    </div>
  )
}
