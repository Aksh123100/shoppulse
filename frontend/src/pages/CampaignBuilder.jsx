import { useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { agentChat, sendCampaign, getCampaigns } from '../lib/api'
import { formatRupees } from '../lib/utils'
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
        const { messages: savedMessages, conversationHistory: savedHistory } = JSON.parse(saved)
        setMessages(savedMessages)
        setConversationHistory(savedHistory)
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
      sessionStorage.setItem(sessionKey, JSON.stringify({ messages, conversationHistory }))
    }
  }, [messages, conversationHistory])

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
      }
    } catch (e) {
      console.error('Campaign lookup failed:', e)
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
      setSending(false)
    }
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex-shrink-0 px-8 py-5 border-b border-roast-700 flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="btn-ghost p-2">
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
          <p className="text-roast-400 text-xs mt-0.5">
            Describe your intent — the agent segments, personalizes, and plans.
          </p>
        </div>

        {/* Send Now CTA — only visible once agent has created a campaign */}
        {detectedCampaign && (
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-xs text-roast-400">Campaign ready</p>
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
        <div className="flex-shrink-0 mx-8 mt-4 card border-gilt/30 bg-gilt/5 flex items-center gap-3 p-4">
          <Sparkles size={14} className="text-gilt flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-gilt uppercase tracking-wider">Acting on opportunity</p>
            <p className="text-cream font-medium text-sm truncate">{opportunity.title}</p>
          </div>
          <p className="text-gilt font-display font-bold text-sm flex-shrink-0">
            {formatRupees(opportunity.revenue_at_stake)} at stake
          </p>
        </div>
      )}

      {/* Chat messages */}
      <div className="flex-1 overflow-y-auto px-8 py-6 space-y-4 scrollbar-thin">
        {messages.map((msg, i) => (
          <ChatMessage key={i} msg={msg} />
        ))}

        {thinking && <ThinkingIndicator />}

        {/* Suggested prompts — only before any user message */}
        {messages.length === 1 && !opportunity && (
          <div className="space-y-2 mt-2">
            <p className="text-xs text-roast-500 uppercase tracking-wider font-medium">Try asking:</p>
            <div className="grid grid-cols-2 gap-2">
              {SUGGESTED_PROMPTS.map((p, i) => (
                <button
                  key={i}
                  onClick={() => sendMessage(p)}
                  disabled={thinking}
                  className="text-left text-sm text-roast-300 bg-roast-800 hover:bg-roast-700 border border-roast-700 hover:border-roast-500 rounded-lg px-4 py-3 transition-all disabled:opacity-40"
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
              <p className="text-xs text-roast-400 mt-0.5">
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
      <div className="flex-shrink-0 px-8 pb-6 pt-3 border-t border-roast-700">
        <div className="flex gap-2 mb-2">
          <input
            type="text"
            value={campaignNameInput}
            onChange={e => setCampaignNameInput(e.target.value)}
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
        <p className="text-xs text-roast-600 mt-2">Enter to send · Shift+Enter for new line</p>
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

function FormattedMessage({ content }) {
  const lines = content.split('\n')
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        if (!line.trim()) return <br key={i} />
        const html = line
          .replace(/\*\*(.+?)\*\*/g, '<strong class="text-cream font-semibold">$1</strong>')
          .replace(/\*(.+?)\*/g, '<em class="text-espresso-300 not-italic font-medium">$1</em>')
          .replace(/`(.+?)`/g, '<code class="bg-roast-900 text-gilt px-1 rounded text-xs font-mono">$1</code>')
        return <p key={i} dangerouslySetInnerHTML={{ __html: html }} />
      })}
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
        <span className="text-xs text-roast-400">Agent thinking…</span>
      </div>
    </div>
  )
}
