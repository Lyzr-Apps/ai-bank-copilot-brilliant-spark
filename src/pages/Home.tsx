import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Send,
  Loader2,
  AlertCircle,
  CheckCircle,
  AlertTriangle,
  User,
  Bot,
  ChevronDown,
  ChevronUp,
  Edit2,
  RefreshCw,
  Clock,
  TrendingUp,
  Shield,
  FileText,
  Info
} from 'lucide-react'
import { callAIAgent } from '@/utils/aiAgent'
import { cn } from '@/lib/utils'

// Agent ID
const ORCHESTRATOR_AGENT_ID = "697b3b9ec03792e039e5cf1c"

// TypeScript interfaces from actual test responses
interface ConversationAnalysis {
  intent: string
  sentiment: string
  urgency: string
  confidence: number
}

interface AccountAnalysis {
  scope_decision: string
  resolvability: string
  risk_level: string
  confidence: number
}

interface ResolutionRecommendation {
  drafted_response: string
  resolution_steps: string[]
  sop_references: string[]
  confidence: number
  requires_human_approval: boolean
}

interface EscalationAssessment {
  escalation_required: boolean
  priority: string
  ticket_id: string
  confidence: number
}

interface UnifiedRecommendation {
  recommended_action: string
  action_confidence: number
  rationale: string
  human_review_required: boolean
  next_steps: string[]
}

interface ConfidenceThresholds {
  overall_confidence: number
  threshold_met: boolean
  low_confidence_areas: string[]
}

interface ConversationState {
  session_id: string
  turn_count: number
  context_summary: string
}

interface OrchestratorResult {
  conversation_analysis: ConversationAnalysis
  account_analysis: AccountAnalysis
  resolution_recommendation: ResolutionRecommendation
  escalation_assessment: EscalationAssessment
  unified_recommendation: UnifiedRecommendation
  confidence_thresholds: ConfidenceThresholds
  conversation_state: ConversationState
}

interface Message {
  id: string
  role: 'customer' | 'dbr'
  content: string
  timestamp: Date
  sentiment?: string
}

interface AuditLogEntry {
  timestamp: Date
  action: string
  confidence?: number
  details: string
}

// Helper Components (defined outside to prevent re-creation)
function ConfidenceMeter({ value, label }: { value: number; label: string }) {
  const getColor = (val: number) => {
    if (val >= 80) return 'bg-green-500'
    if (val >= 50) return 'bg-amber-500'
    return 'bg-red-500'
  }

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-gray-600">{label}</span>
        <span className="font-semibold text-gray-900">{value}%</span>
      </div>
      <Progress value={value} className={cn("h-2", getColor(value))} />
    </div>
  )
}

function SentimentBadge({ sentiment }: { sentiment: string }) {
  const getVariant = (sent: string) => {
    const s = sent.toLowerCase()
    if (s.includes('frustrated') || s.includes('angry') || s.includes('negative')) {
      return 'bg-red-100 text-red-800 border-red-300'
    }
    if (s.includes('neutral')) {
      return 'bg-gray-100 text-gray-800 border-gray-300'
    }
    return 'bg-green-100 text-green-800 border-green-300'
  }

  return (
    <Badge className={cn("text-xs border", getVariant(sentiment))}>
      {sentiment}
    </Badge>
  )
}

function UrgencyBadge({ urgency }: { urgency: string }) {
  const getVariant = (urg: string) => {
    const u = urg.toLowerCase()
    if (u.includes('critical') || u.includes('urgent')) {
      return 'bg-red-100 text-red-800 border-red-300'
    }
    if (u.includes('high')) {
      return 'bg-amber-100 text-amber-800 border-amber-300'
    }
    return 'bg-blue-100 text-blue-800 border-blue-300'
  }

  return (
    <Badge className={cn("text-xs border", getVariant(urgency))}>
      {urgency.toUpperCase()}
    </Badge>
  )
}

function RiskBadge({ risk }: { risk: string }) {
  const getVariant = (r: string) => {
    const rl = r.toLowerCase()
    if (rl.includes('critical') || rl.includes('high')) {
      return 'bg-red-100 text-red-800 border-red-300'
    }
    if (rl.includes('medium')) {
      return 'bg-amber-100 text-amber-800 border-amber-300'
    }
    return 'bg-green-100 text-green-800 border-green-300'
  }

  return (
    <Badge className={cn("text-xs border", getVariant(risk))}>
      <Shield className="w-3 h-3 mr-1" />
      {risk}
    </Badge>
  )
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'customer',
      content: 'I tried to make a payment of $5000 but it got declined. This is urgent, I need to pay my vendor today. My account number is 123456789.',
      timestamp: new Date(),
      sentiment: 'frustrated'
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [aiResponse, setAiResponse] = useState<OrchestratorResult | null>(null)
  const [editedResponse, setEditedResponse] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([])
  const [showAudit, setShowAudit] = useState(false)
  const [expandedSections, setExpandedSections] = useState({
    rationale: false,
    resolutionSteps: false,
    nextSteps: false
  })

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const addAuditLog = (action: string, confidence?: number, details?: string) => {
    setAuditLog(prev => [{
      timestamp: new Date(),
      action,
      confidence,
      details: details || ''
    }, ...prev])
  }

  const analyzeMessage = async () => {
    if (!input.trim() && messages.length === 0) return

    const messageToAnalyze = input.trim() || messages[messages.length - 1].content

    if (input.trim()) {
      const newMessage: Message = {
        id: Date.now().toString(),
        role: 'customer',
        content: input,
        timestamp: new Date()
      }
      setMessages(prev => [...prev, newMessage])
      setInput('')
    }

    setLoading(true)
    addAuditLog('AI Analysis Started', undefined, `Analyzing customer message`)

    try {
      const result = await callAIAgent(messageToAnalyze, ORCHESTRATOR_AGENT_ID)

      if (result.success && result.response.status === 'success') {
        const data = result.response.result as OrchestratorResult
        setAiResponse(data)
        setEditedResponse(data.resolution_recommendation.drafted_response)

        addAuditLog(
          'AI Analysis Complete',
          data.confidence_thresholds.overall_confidence,
          `Intent: ${data.conversation_analysis.intent}, Action: ${data.unified_recommendation.recommended_action}`
        )
      } else {
        addAuditLog('AI Analysis Failed', undefined, result.error || 'Unknown error')
      }
    } catch (error) {
      addAuditLog('AI Analysis Error', undefined, String(error))
    } finally {
      setLoading(false)
    }
  }

  const handleApproveAndSend = () => {
    const dbrMessage: Message = {
      id: Date.now().toString(),
      role: 'dbr',
      content: editedResponse,
      timestamp: new Date()
    }
    setMessages(prev => [...prev, dbrMessage])
    addAuditLog('Response Approved & Sent', aiResponse?.resolution_recommendation.confidence, 'DBR approved AI recommendation')
    setIsEditing(false)
  }

  const handleEditResponse = () => {
    setIsEditing(true)
    addAuditLog('Response Edited', undefined, 'DBR manually editing AI-generated response')
  }

  const handleOverride = () => {
    addAuditLog('AI Overridden', undefined, 'DBR chose to override AI recommendation')
    setEditedResponse('')
    setIsEditing(true)
  }

  const handleReanalyze = () => {
    addAuditLog('Re-analysis Requested', undefined, 'DBR requested fresh AI analysis')
    analyzeMessage()
  }

  const toggleSection = (section: keyof typeof expandedSections) => {
    setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }))
  }

  return (
    <div className="h-screen flex flex-col" style={{ backgroundColor: '#f8fafc' }}>
      {/* Header */}
      <header className="border-b" style={{ backgroundColor: '#1a365d' }}>
        <div className="px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#2c5282' }}>
              <Bot className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Digital Bank Chat Co-Pilot</h1>
              <p className="text-xs" style={{ color: '#90cdf4' }}>AI-Powered Customer Operations Assistant</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium text-white">DBR Operator</p>
              <p className="text-xs" style={{ color: '#90cdf4' }}>Active Session</p>
            </div>
            <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: '#2c5282' }}>
              <User className="w-5 h-5 text-white" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel - Chat Interface (40%) */}
        <div className="w-2/5 border-r flex flex-col bg-white">
          <div className="border-b px-6 py-3" style={{ backgroundColor: '#edf2f7' }}>
            <h2 className="font-semibold" style={{ color: '#1a365d' }}>Customer Conversation</h2>
            <p className="text-xs text-gray-500">Real-time chat with AI sentiment analysis</p>
          </div>

          {/* Messages */}
          <ScrollArea className="flex-1 px-6 py-4">
            <div className="space-y-4">
              {messages.map(msg => (
                <div key={msg.id} className={cn("flex gap-3", msg.role === 'dbr' && 'flex-row-reverse')}>
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0",
                    msg.role === 'customer' ? 'bg-gray-200' : 'bg-blue-100'
                  )}>
                    {msg.role === 'customer' ? (
                      <User className="w-4 h-4 text-gray-600" />
                    ) : (
                      <Bot className="w-4 h-4" style={{ color: '#1a365d' }} />
                    )}
                  </div>
                  <div className={cn("flex-1 space-y-1", msg.role === 'dbr' && 'flex flex-col items-end')}>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-gray-900">
                        {msg.role === 'customer' ? 'Customer' : 'DBR Agent'}
                      </span>
                      {msg.sentiment && <SentimentBadge sentiment={msg.sentiment} />}
                      <span className="text-xs text-gray-400">
                        {msg.timestamp.toLocaleTimeString()}
                      </span>
                    </div>
                    <div className={cn(
                      "px-4 py-3 rounded-lg text-sm",
                      msg.role === 'customer'
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-white',
                      msg.role === 'dbr' && { backgroundColor: '#1a365d' }
                    )}>
                      {msg.content}
                    </div>
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex items-center gap-2 text-gray-500 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>AI analyzing message...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </ScrollArea>

          {/* Input Area */}
          <div className="border-t p-4 space-y-2">
            <div className="flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && !loading && analyzeMessage()}
                placeholder="Type customer message to analyze..."
                disabled={loading}
                className="flex-1"
              />
              <Button
                onClick={analyzeMessage}
                disabled={loading || !input.trim()}
                style={{ backgroundColor: '#1a365d' }}
                className="text-white"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
            </div>
            <p className="text-xs text-gray-500">Press Enter to send or click to analyze with AI</p>
          </div>
        </div>

        {/* Right Panel - AI Dashboard (60%) */}
        <div className="flex-1 overflow-auto" style={{ backgroundColor: '#f8fafc' }}>
          <ScrollArea className="h-full">
            <div className="p-6 space-y-4">
              {!aiResponse && !loading && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Info className="w-5 h-5" style={{ color: '#1a365d' }} />
                      AI Recommendations
                    </CardTitle>
                    <CardDescription>
                      Send a customer message to get AI-powered analysis and recommendations
                    </CardDescription>
                  </CardHeader>
                </Card>
              )}

              {loading && (
                <Card>
                  <CardContent className="py-12 flex flex-col items-center justify-center">
                    <Loader2 className="w-12 h-12 animate-spin mb-4" style={{ color: '#1a365d' }} />
                    <p className="text-gray-600">Analyzing with AI agents...</p>
                  </CardContent>
                </Card>
              )}

              {aiResponse && (
                <>
                  {/* Issue Summary Card */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <FileText className="w-5 h-5" style={{ color: '#1a365d' }} />
                        Issue Summary
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-500 mb-1">Intent Classification</p>
                          <Badge className="bg-blue-100 text-blue-800 border border-blue-300">
                            {aiResponse.conversation_analysis.intent}
                          </Badge>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 mb-1">Sentiment</p>
                          <SentimentBadge sentiment={aiResponse.conversation_analysis.sentiment} />
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 mb-1">Urgency Level</p>
                          <UrgencyBadge urgency={aiResponse.conversation_analysis.urgency} />
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 mb-1">Risk Assessment</p>
                          <RiskBadge risk={aiResponse.account_analysis.risk_level} />
                        </div>
                      </div>

                      <Separator />

                      <div>
                        <p className="text-xs text-gray-500 mb-2">Context Summary</p>
                        <p className="text-sm text-gray-700">{aiResponse.conversation_state.context_summary}</p>
                      </div>

                      <ConfidenceMeter
                        value={aiResponse.conversation_analysis.confidence}
                        label="Analysis Confidence"
                      />
                    </CardContent>
                  </Card>

                  {/* Resolution Card */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <CheckCircle className="w-5 h-5" style={{ color: '#38a169' }} />
                          AI-Generated Response
                        </span>
                        {aiResponse.resolution_recommendation.requires_human_approval && (
                          <Badge className="bg-amber-100 text-amber-800 border border-amber-300">
                            <AlertTriangle className="w-3 h-3 mr-1" />
                            Requires Approval
                          </Badge>
                        )}
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-xs text-gray-500">Proposed Response</p>
                          {!isEditing && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={handleEditResponse}
                              className="h-7 text-xs"
                            >
                              <Edit2 className="w-3 h-3 mr-1" />
                              Edit
                            </Button>
                          )}
                        </div>
                        <Textarea
                          value={editedResponse}
                          onChange={(e) => setEditedResponse(e.target.value)}
                          disabled={!isEditing}
                          rows={8}
                          className="text-sm"
                        />
                      </div>

                      <div>
                        <button
                          onClick={() => toggleSection('resolutionSteps')}
                          className="flex items-center justify-between w-full text-left"
                        >
                          <p className="text-xs font-medium text-gray-700">Resolution Steps ({aiResponse.resolution_recommendation.resolution_steps.length})</p>
                          {expandedSections.resolutionSteps ? (
                            <ChevronUp className="w-4 h-4 text-gray-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-gray-400" />
                          )}
                        </button>
                        {expandedSections.resolutionSteps && (
                          <ol className="mt-2 space-y-2 pl-5 list-decimal">
                            {aiResponse.resolution_recommendation.resolution_steps.map((step, idx) => (
                              <li key={idx} className="text-sm text-gray-600">{step}</li>
                            ))}
                          </ol>
                        )}
                      </div>

                      <div>
                        <p className="text-xs text-gray-500 mb-2">SOP References</p>
                        <div className="flex flex-wrap gap-2">
                          {aiResponse.resolution_recommendation.sop_references.map((sop, idx) => (
                            <Badge key={idx} variant="outline" className="text-xs">
                              <FileText className="w-3 h-3 mr-1" />
                              {sop}
                            </Badge>
                          ))}
                        </div>
                      </div>

                      <ConfidenceMeter
                        value={aiResponse.resolution_recommendation.confidence}
                        label="Resolution Confidence"
                      />
                    </CardContent>
                  </Card>

                  {/* Risk Assessment Card */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Shield className="w-5 h-5" style={{ color: '#1a365d' }} />
                        Risk Assessment
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-500 mb-1">Scope Decision</p>
                          <Badge className={cn(
                            "border",
                            aiResponse.account_analysis.scope_decision === 'in_scope'
                              ? 'bg-green-100 text-green-800 border-green-300'
                              : 'bg-red-100 text-red-800 border-red-300'
                          )}>
                            {aiResponse.account_analysis.scope_decision}
                          </Badge>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500 mb-1">Resolvability</p>
                          <Badge variant="outline" className="text-xs">
                            {aiResponse.account_analysis.resolvability}
                          </Badge>
                        </div>
                      </div>

                      {aiResponse.confidence_thresholds.low_confidence_areas.length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-gray-700 mb-2">Low Confidence Areas</p>
                          <ul className="space-y-1">
                            {aiResponse.confidence_thresholds.low_confidence_areas.map((area, idx) => (
                              <li key={idx} className="text-xs text-amber-700 flex items-start gap-2">
                                <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                <span>{area}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <ConfidenceMeter
                        value={aiResponse.account_analysis.confidence}
                        label="Account Analysis Confidence"
                      />
                    </CardContent>
                  </Card>

                  {/* Escalation Card */}
                  {aiResponse.escalation_assessment.escalation_required && (
                    <Card className="border-red-200">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <TrendingUp className="w-5 h-5 text-red-600" />
                          Escalation Required
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Priority</p>
                            <Badge className="bg-red-100 text-red-800 border border-red-300">
                              {aiResponse.escalation_assessment.priority}
                            </Badge>
                          </div>
                          <div>
                            <p className="text-xs text-gray-500 mb-1">Ticket ID</p>
                            <Badge variant="outline" className="text-xs font-mono">
                              {aiResponse.escalation_assessment.ticket_id}
                            </Badge>
                          </div>
                        </div>

                        <div>
                          <button
                            onClick={() => toggleSection('rationale')}
                            className="flex items-center justify-between w-full text-left"
                          >
                            <p className="text-xs font-medium text-gray-700">Escalation Rationale</p>
                            {expandedSections.rationale ? (
                              <ChevronUp className="w-4 h-4 text-gray-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-gray-400" />
                            )}
                          </button>
                          {expandedSections.rationale && (
                            <p className="mt-2 text-sm text-gray-600">
                              {aiResponse.unified_recommendation.rationale}
                            </p>
                          )}
                        </div>

                        <ConfidenceMeter
                          value={aiResponse.escalation_assessment.confidence}
                          label="Escalation Confidence"
                        />
                      </CardContent>
                    </Card>
                  )}

                  {/* Unified Recommendation Card */}
                  <Card className="border-2" style={{ borderColor: '#1a365d' }}>
                    <CardHeader>
                      <CardTitle className="flex items-center justify-between">
                        <span className="flex items-center gap-2" style={{ color: '#1a365d' }}>
                          <Bot className="w-5 h-5" />
                          AI Recommendation
                        </span>
                        <Badge
                          className="text-white"
                          style={{ backgroundColor: '#1a365d' }}
                        >
                          {aiResponse.unified_recommendation.recommended_action}
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div>
                        <button
                          onClick={() => toggleSection('nextSteps')}
                          className="flex items-center justify-between w-full text-left"
                        >
                          <p className="text-xs font-medium text-gray-700">Next Steps ({aiResponse.unified_recommendation.next_steps.length})</p>
                          {expandedSections.nextSteps ? (
                            <ChevronUp className="w-4 h-4 text-gray-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-gray-400" />
                          )}
                        </button>
                        {expandedSections.nextSteps && (
                          <ol className="mt-2 space-y-2 pl-5 list-decimal">
                            {aiResponse.unified_recommendation.next_steps.map((step, idx) => (
                              <li key={idx} className="text-sm text-gray-600">{step}</li>
                            ))}
                          </ol>
                        )}
                      </div>

                      <ConfidenceMeter
                        value={aiResponse.unified_recommendation.action_confidence}
                        label="Overall Confidence"
                      />

                      {aiResponse.unified_recommendation.human_review_required && (
                        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-md">
                          <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                          <p className="text-xs text-amber-800">Human review required before proceeding</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Action Bar */}
                  <Card>
                    <CardContent className="pt-6">
                      <div className="flex flex-wrap gap-3">
                        <Button
                          onClick={handleApproveAndSend}
                          className="text-white flex-1"
                          style={{ backgroundColor: '#38a169' }}
                        >
                          <CheckCircle className="w-4 h-4 mr-2" />
                          Approve & Send
                        </Button>
                        <Button
                          onClick={handleEditResponse}
                          variant="outline"
                          className="flex-1"
                        >
                          <Edit2 className="w-4 h-4 mr-2" />
                          Edit Response
                        </Button>
                        <Button
                          onClick={handleOverride}
                          variant="outline"
                          className="text-gray-600"
                        >
                          Override AI
                        </Button>
                        <Button
                          onClick={handleReanalyze}
                          variant="ghost"
                          className="text-gray-600"
                        >
                          <RefreshCw className="w-4 h-4 mr-2" />
                          Re-analyze
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Audit Trail Sidebar */}
        <div className={cn(
          "border-l bg-white transition-all duration-300",
          showAudit ? "w-80" : "w-12"
        )}>
          <div className="h-full flex flex-col">
            <button
              onClick={() => setShowAudit(!showAudit)}
              className="p-3 border-b flex items-center justify-center hover:bg-gray-50"
            >
              {showAudit ? (
                <ChevronUp className="w-5 h-5 text-gray-600" />
              ) : (
                <Clock className="w-5 h-5 text-gray-600" />
              )}
            </button>

            {showAudit && (
              <>
                <div className="px-4 py-3 border-b">
                  <h3 className="font-semibold text-sm" style={{ color: '#1a365d' }}>Audit Trail</h3>
                  <p className="text-xs text-gray-500">All AI decisions & actions</p>
                </div>
                <ScrollArea className="flex-1 px-4 py-3">
                  <div className="space-y-3">
                    {auditLog.map((log, idx) => (
                      <div key={idx} className="pb-3 border-b border-gray-100 last:border-0">
                        <div className="flex items-start gap-2">
                          <div className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0" style={{ backgroundColor: '#1a365d' }} />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-gray-900">{log.action}</p>
                            {log.details && (
                              <p className="text-xs text-gray-500 mt-0.5">{log.details}</p>
                            )}
                            {log.confidence !== undefined && (
                              <p className="text-xs text-gray-400 mt-0.5">
                                Confidence: {log.confidence}%
                              </p>
                            )}
                            <p className="text-xs text-gray-400 mt-1">
                              {log.timestamp.toLocaleTimeString()}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                    {auditLog.length === 0 && (
                      <p className="text-xs text-gray-400 text-center py-8">No audit entries yet</p>
                    )}
                  </div>
                </ScrollArea>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
