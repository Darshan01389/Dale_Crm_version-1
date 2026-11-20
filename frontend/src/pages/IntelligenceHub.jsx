import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  BrainCircuit, ShieldCheck, Activity, Sparkles, AlertTriangle, CheckCircle, 
  XCircle, RefreshCw, Layers, MessageSquare, Zap, BarChart2, Eye, Database,
  ArrowUpRight, ArrowDownRight, UserCheck, Clock, Send, Play, Cpu
} from 'lucide-react';

const TABS = [
  { id: 'scoring', label: 'Lead Scoring & Priority', icon: BrainCircuit },
  { id: 'sentiment', label: 'Conversation Intelligence', icon: MessageSquare },
  { id: 'xai', label: 'Explainable AI (SHAP)', icon: Eye },
  { id: 'decisions', label: 'Decision Engine & Actions', icon: Sparkles },
  { id: 'approvals', label: 'Human Approval Center', icon: ShieldCheck },
  { id: 'ingestion', label: 'Multi-Source Ingestion', icon: Database },
  { id: 'monitoring', label: 'Model Performance & Retraining', icon: BarChart2 },
  { id: 'audit', label: 'Audit Logs', icon: Layers },
];

export default function IntelligenceHub() {
  const [activeTab, setActiveTab] = useState('scoring');
  const [leads, setLeads] = useState([]);
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [loading, setLoading] = useState(false);
  const [notification, setNotification] = useState(null);

  // Module states
  const [scoringData, setScoringData] = useState(null);
  const [xaiData, setXaiData] = useState(null);
  const [convXaiData, setConvXaiData] = useState(null);
  const [decisionsData, setDecisionsData] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [monitoringData, setMonitoringData] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [interactions, setInteractions] = useState([]);

  // Conversation Intelligence test form
  const [testText, setTestText] = useState(
    "We really liked the product demo and CRM feature set. However, the pricing is slightly expensive and over our approved budget for this quarter. Does your team provide custom API integration with our SAP ERP?"
  );
  const [analysisResult, setAnalysisResult] = useState(null);

  // Ingestion form state
  const [ingestForm, setIngestForm] = useState({
    channel: 'website',
    source_platform: 'Landing Page Form',
    title: 'Vikramaditya Singhania',
    email: 'vikram@singhaniagroup.in',
    phone: '+919876543210',
    company_name: 'Singhania Logistics Ltd',
    occupation: 'VP of Operations',
    deal_value: 350000,
    notes: 'Inquiring about multi-tenant fleet tracking CRM integration.',
  });
  const [ingestResult, setIngestResult] = useState(null);

  const showToast = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 4000);
  };

  // Fetch initial leads
  useEffect(() => {
    fetchLeads();
  }, []);

  const fetchLeads = async () => {
    try {
      const res = await axios.get('/api/leads');
      const leadList = res.data?.leads || (Array.isArray(res.data) ? res.data : []);
      setLeads(leadList);
      if (leadList.length > 0 && !selectedLeadId) {
        setSelectedLeadId(leadList[0].id);
      }
    } catch (e) {
      console.warn('Could not fetch leads directly:', e);
    }
  };

  // Load active tab data
  useEffect(() => {
    if (activeTab === 'scoring' && selectedLeadId) {
      loadScoring(selectedLeadId);
    } else if (activeTab === 'xai' && selectedLeadId) {
      loadXAI(selectedLeadId);
    } else if (activeTab === 'decisions' && selectedLeadId) {
      loadDecisions(selectedLeadId);
    } else if (activeTab === 'approvals') {
      loadApprovals();
    } else if (activeTab === 'monitoring') {
      loadMonitoring();
    } else if (activeTab === 'audit') {
      loadAuditLogs();
    }
  }, [activeTab, selectedLeadId]);

  const loadScoring = async (lid) => {
    setLoading(true);
    try {
      const res = await axios.get(`/api/intelligence/scoring/${lid}`);
      setScoringData(res.data);
    } catch (e) {
      console.error(e);
      showToast('Error loading scoring data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const recalculateScoring = async () => {
    if (!selectedLeadId) return;
    setLoading(true);
    try {
      await axios.post(`/api/intelligence/scoring/recalculate/${selectedLeadId}`);
      showToast('Scoring recalculated & audited on live CRM signals!');
      loadScoring(selectedLeadId);
    } catch (e) {
      showToast('Recalculation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadXAI = async (lid) => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        axios.get(`/api/intelligence/xai/attribution/${lid}`),
        axios.get(`/api/intelligence/xai/conversion-explanation/${lid}`),
      ]);
      setXaiData(pRes.data);
      setConvXaiData(cRes.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadDecisions = async (lid) => {
    setLoading(true);
    try {
      const res = await axios.get(`/api/intelligence/decisions/${lid}`);
      setDecisionsData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadApprovals = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/intelligence/approvals/pending');
      setApprovals(res.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const reviewApproval = async (approvalId, approved, reason = '') => {
    try {
      const res = await axios.post(`/api/intelligence/approvals/${approvalId}/review`, {
        approved,
        rejection_reason: reason,
      });
      showToast(res.data.message || 'Approval processed.');
      loadApprovals();
    } catch (e) {
      showToast(e.response?.data?.detail || 'Approval review failed', 'error');
    }
  };

  const loadMonitoring = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/intelligence/monitoring/dashboard');
      setMonitoringData(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const triggerRetraining = async () => {
    setLoading(true);
    try {
      const res = await axios.post('/api/intelligence/monitoring/retrain');
      showToast(res.data.message || 'Model retrained successfully!');
      loadMonitoring();
    } catch (e) {
      showToast(e.response?.data?.detail || 'Retraining failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadAuditLogs = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/intelligence/audit-logs');
      setAuditLogs(res.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const runConversationAnalysis = async () => {
    setLoading(true);
    try {
      const res = await axios.post('/api/intelligence/conversation/analyze', {
        text: testText,
        title: leads.find(l => l.id === selectedLeadId)?.title || 'Prospect',
        lead_id: selectedLeadId || null,
      });
      setAnalysisResult(res.data);
      showToast('Conversation analysis complete!');
    } catch (e) {
      showToast('Analysis error', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleIngest = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await axios.post('/api/intelligence/ingest', ingestForm);
      setIngestResult(res.data);
      showToast(res.data.message);
      fetchLeads();
    } catch (e) {
      showToast(e.response?.data?.detail || 'Ingestion failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const proposeActionFromRecommendation = async (rec) => {
    try {
      const res = await axios.post('/api/intelligence/agent/propose-action', {
        tool_name: rec.suggested_action,
        tool_arguments: rec.tool_arguments,
        lead_id: selectedLeadId,
        rationale: rec.description,
      });
      showToast(res.data.message);
      if (res.data.requires_human_approval) {
        showToast('Action queued for Human Approval in Center', 'info');
      }
    } catch (e) {
      showToast(e.response?.data?.detail || 'Action proposal failed', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <BrainCircuit className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                Dale Multimodal Intelligence OS
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-medium">
                  Autonomous v2.0
                </span>
              </h1>
              <p className="text-sm text-slate-400">
                Explainable Multimodal Sales Intelligence, Dynamic Priority Scoring & Controlled Agentic Automation
              </p>
            </div>
          </div>
        </div>

        {/* Global Lead Selector */}
        {['scoring', 'xai', 'decisions', 'sentiment'].includes(activeTab) && (
          <div className="flex items-center gap-3 bg-slate-900 border border-slate-800 p-2 rounded-xl">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider pl-2">Active Lead:</span>
            <select
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
              className="bg-slate-950 border border-slate-700 text-sm rounded-lg px-3 py-1.5 text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({l.status || 'new'})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Notification Toast */}
      {notification && (
        <div className={`p-4 rounded-xl border flex items-center gap-3 ${
          notification.type === 'error' ? 'bg-rose-500/10 border-rose-500/30 text-rose-300' :
          notification.type === 'info' ? 'bg-sky-500/10 border-sky-500/30 text-sky-300' :
          'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
        }`}>
          {notification.type === 'error' ? <AlertTriangle className="w-5 h-5 flex-shrink-0" /> : <CheckCircle className="w-5 h-5 flex-shrink-0" />}
          <span className="text-sm font-medium">{notification.msg}</span>
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              {tab.id === 'approvals' && approvals.length > 0 && (
                <span className="ml-1.5 px-2 py-0.2 text-xs rounded-full bg-amber-500 text-slate-950 font-bold">
                  {approvals.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 1: INTELLIGENT LEAD SCORING & PRIORITY                     */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'scoring' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-semibold text-white">Dual Output: Conversion Probability vs Dynamic Priority</h2>
              <p className="text-xs text-slate-400">Strictly decoupled probability estimation & urgency priority index</p>
            </div>
            <button
              onClick={recalculateScoring}
              disabled={loading}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800 text-sm font-medium transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Recalculate On Live CRM Signals
            </button>
          </div>

          {scoringData ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Output A: Machine Learning Conversion Probability */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
                      <BarChart2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white">A. Conversion Probability (ML)</h3>
                      <p className="text-xs text-slate-400">Random Forest / Gradient Boosting Classification</p>
                    </div>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono">
                    {scoringData.conversion_probability?.model_algorithm || 'RandomForest'}
                  </span>
                </div>

                <div className="flex items-baseline gap-4 py-3">
                  <span className="text-5xl font-black tracking-tight text-blue-400">
                    {scoringData.conversion_probability?.conversion_probability}%
                  </span>
                  <div className="text-xs text-slate-400 space-y-1">
                    <div>Confidence Metric: <span className="text-slate-200 font-semibold">{scoringData.conversion_probability?.conversion_confidence}</span></div>
                    <div>Provenance: <span className="text-slate-200 font-semibold">{scoringData.conversion_probability?.model_version}</span></div>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-slate-950 rounded-full h-3 overflow-hidden border border-slate-800">
                  <div 
                    className="bg-blue-500 h-full rounded-full transition-all duration-500" 
                    style={{ width: `${scoringData.conversion_probability?.conversion_probability}%` }}
                  />
                </div>

                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800/80 text-xs text-slate-400 space-y-2">
                  <div className="font-semibold text-slate-300">Feature Inputs Snapshot:</div>
                  <div className="grid grid-cols-2 gap-2 text-slate-400">
                    <div>Pipeline Stage: <span className="text-slate-200">{scoringData.conversion_probability?.feature_snapshot?.pipeline_stage}</span></div>
                    <div>Lead Source: <span className="text-slate-200">{scoringData.conversion_probability?.feature_snapshot?.lead_source}</span></div>
                    <div>Website Visits: <span className="text-slate-200">{scoringData.conversion_probability?.feature_snapshot?.website_visits}</span></div>
                    <div>Days Since Contact: <span className="text-slate-200">{scoringData.conversion_probability?.feature_snapshot?.days_since_last_contact?.toFixed(1)}</span></div>
                  </div>
                </div>
              </div>

              {/* Output B: Dynamic Lead Priority Scoring */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      <Zap className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-white">B. Dynamic Lead Priority</h3>
                      <p className="text-xs text-slate-400">Independent Urgency, Engagement & Intent Matrix</p>
                    </div>
                  </div>
                  <span className={`text-xs px-3 py-1 rounded-md font-bold uppercase tracking-wider ${
                    scoringData.dynamic_lead_priority?.priority_level === 'HIGH' ? 'bg-rose-500/20 border border-rose-500/40 text-rose-300' :
                    scoringData.dynamic_lead_priority?.priority_level === 'MEDIUM' ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300' :
                    'bg-slate-500/20 border border-slate-500/40 text-slate-300'
                  }`}>
                    {scoringData.dynamic_lead_priority?.priority_level} PRIORITY
                  </span>
                </div>

                <div className="flex items-baseline gap-4 py-3">
                  <span className="text-5xl font-black tracking-tight text-amber-400">
                    {scoringData.dynamic_lead_priority?.priority_score}
                  </span>
                  <div className="text-xs text-slate-400 space-y-1">
                    <div>Urgency Grade: <span className="text-amber-300 font-bold">{scoringData.dynamic_lead_priority?.urgency_level}</span></div>
                    <div>Conversion Weight: <span className="text-slate-200 font-semibold">{scoringData.dynamic_lead_priority?.breakdown?.conversion_probability_factor} pts</span></div>
                  </div>
                </div>

                {/* Priority Explanations */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Grounding Explanations:</div>
                  <div className="space-y-1.5">
                    {scoringData.dynamic_lead_priority?.reasons?.map((r, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs bg-slate-950 p-2.5 rounded-lg border border-slate-800/70 text-slate-300">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-slate-500 bg-slate-900/40 rounded-2xl border border-slate-800">
              Select an active lead above to view intelligent conversion prediction and dynamic priority.
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 2: CONVERSATION INTELLIGENCE & ASPECT-BASED SENTIMENT     */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'sentiment' && (
        <div className="space-y-6">
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-indigo-400" />
              Multimodal Conversation Intelligence & Aspect-Based Sentiment Analysis
            </h2>
            <p className="text-xs text-slate-400">
              Evaluates transcripts or inbound inquiries across 6 operational aspects: Product Quality, Pricing, Customer Service, Delivery, Requirements & Competitors.
            </p>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Communication Transcript / Customer Ingestion Snippet:</label>
              <textarea
                rows={3}
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-sm text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
              />
            </div>

            <button
              onClick={runConversationAnalysis}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition"
            >
              <Cpu className="w-4 h-4" />
              Analyze Communication NLP
            </button>
          </div>

          {analysisResult && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Overall & Intent Card */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider border-b border-slate-800 pb-2">
                  Customer Intent & Overall
                </h3>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Sentiment Category:</span>
                  <span className={`text-xs px-2.5 py-1 rounded-md font-bold ${
                    analysisResult.overall_sentiment === 'POSITIVE' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                    analysisResult.overall_sentiment === 'NEGATIVE' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                    'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                  }`}>
                    {analysisResult.overall_sentiment} ({analysisResult.sentiment_score})
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-400">Primary Customer Intent:</span>
                  <div className="mt-1 p-2.5 bg-slate-950 rounded-xl border border-slate-800 font-medium text-sm text-indigo-300">
                    {analysisResult.primary_intent}
                  </div>
                </div>

                <div>
                  <span className="text-xs text-slate-400">Identified Objections:</span>
                  <div className="mt-2 space-y-2">
                    {analysisResult.identified_objections?.length > 0 ? (
                      analysisResult.identified_objections.map((obj, i) => (
                        <div key={i} className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300">
                          <span className="font-bold">{obj.objection_type}:</span> {obj.description}
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-slate-500">No active objections detected.</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Aspect Sentiments */}
              <div className="lg:col-span-2 bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider border-b border-slate-800 pb-2">
                  Aspect-Based Sentiment Decomposition
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {Object.entries(analysisResult.aspect_sentiments || {}).map(([aspect, data]) => (
                    <div key={aspect} className="p-3 bg-slate-950 rounded-xl border border-slate-800/80 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200 capitalize">{aspect.replace('_', ' ')}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          data.label === 'POSITIVE' ? 'bg-emerald-500/20 text-emerald-400' :
                          data.label === 'NEGATIVE' ? 'bg-rose-500/20 text-rose-400' :
                          data.label === 'NEUTRAL' ? 'bg-amber-500/20 text-amber-400' :
                          'bg-slate-800 text-slate-500'
                        }`}>
                          {data.label} ({data.score})
                        </span>
                      </div>
                      {data.evidence_snippet && (
                        <p className="text-[11px] text-slate-400 italic line-clamp-2">
                          "{data.evidence_snippet}"
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Executive Summary */}
                <div className="pt-2">
                  <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Conversation Executive Summary:</span>
                  <div className="mt-1.5 p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300 leading-relaxed">
                    {analysisResult.summary}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 3: EXPLAINABLE ARTIFICIAL INTELLIGENCE (SHAP)              */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'xai' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Lead Priority SHAP Waterfall */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="font-semibold text-white">Lead Priority SHAP Marginal Decomposition</h3>
                  <p className="text-xs text-slate-400">Additivity verified: S(x) = φ₀ + Σφᵢ</p>
                </div>
                <span className="text-xs font-mono text-slate-400">
                  Total Score: <strong className="text-amber-400 text-sm">{xaiData?.total_score}</strong>
                </span>
              </div>

              {xaiData?.attributions?.map((attr, idx) => (
                <div key={idx} className="space-y-1 bg-slate-950 p-3 rounded-xl border border-slate-800/80">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-slate-300">{attr.feature_label}</span>
                    <span className={`font-mono font-bold ${
                      attr.marginal_contribution > 0 ? 'text-emerald-400' :
                      attr.marginal_contribution < 0 ? 'text-rose-400' : 'text-slate-400'
                    }`}>
                      {attr.marginal_contribution > 0 ? `+${attr.marginal_contribution}` : attr.marginal_contribution} pts
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">{attr.description}</p>
                </div>
              ))}
            </div>

            {/* Conversion Probability Model Explainability */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="font-semibold text-white">Conversion Probability Feature Drivers</h3>
                  <p className="text-xs text-slate-400">Positive and negative contributors grounded in model predictions</p>
                </div>
                <span className="text-xs font-mono text-blue-400 text-sm font-bold">
                  {convXaiData?.conversion_probability}% Probability
                </span>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" /> Positive Accelerators:
                </span>
                {convXaiData?.positive_contributions?.map((p, i) => (
                  <div key={i} className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-emerald-300">
                      <span>{p.feature}: {p.value}</span>
                      <span>+{p.impact}%</span>
                    </div>
                    <p className="text-[11px] text-emerald-400/80">{p.explanation}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2 pt-2">
                <span className="text-xs font-semibold text-rose-400 uppercase tracking-wider flex items-center gap-1">
                  <ArrowDownRight className="w-3.5 h-3.5" /> Friction Factors / Risks:
                </span>
                {convXaiData?.negative_contributions?.map((n, i) => (
                  <div key={i} className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs space-y-1">
                    <div className="flex justify-between font-semibold text-rose-300">
                      <span>{n.feature}: {n.value}</span>
                      <span>{n.impact}%</span>
                    </div>
                    <p className="text-[11px] text-rose-400/80">{n.explanation}</p>
                  </div>
                ))}
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300">
                <strong>Natural Language Synthesis:</strong> {convXaiData?.summary_explanation}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 4: DECISION ENGINE & GROUNDED RECOMMENDATIONS              */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'decisions' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-lg font-semibold text-white">Context-Aware Decision Engine</h2>
              <p className="text-xs text-slate-400">Contextual recommendations grounded in customer profile, interactions, and ML metrics</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {decisionsData?.recommendations?.map((rec, i) => (
              <div key={i} className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] px-2.5 py-1 rounded-full font-bold bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 uppercase tracking-wider">
                      {rec.type}
                    </span>
                    <span className="text-xs font-mono text-emerald-400">
                      {Math.round(rec.confidence * 100)}% Confidence
                    </span>
                  </div>
                  <h4 className="font-semibold text-white text-sm">{rec.title}</h4>
                  <p className="text-xs text-slate-400 leading-relaxed">{rec.description}</p>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
                  <span className="text-xs text-slate-500 font-mono">Tool: {rec.suggested_action}</span>
                  <button
                    onClick={() => proposeActionFromRecommendation(rec)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Dispatch Tool
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 5: HUMAN APPROVAL CENTER (MODULE 8)                        */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-400" />
                Human-in-the-Loop Action Approval Center
              </h2>
              <p className="text-xs text-slate-400">
                Safety gate for consequential AI agent operations. Consequential stage changes and lead assignments require manual sign-off.
              </p>
            </div>
            <button
              onClick={loadApprovals}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Queue
            </button>
          </div>

          {approvals.length > 0 ? (
            <div className="space-y-3">
              {approvals.map((appr) => (
                <div key={appr.id} className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2.5 py-0.5 rounded font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        PENDING SIGN-OFF
                      </span>
                      <span className="text-xs text-slate-500">Requested by: {appr.requested_by}</span>
                    </div>
                    <h4 className="font-semibold text-white text-sm">{appr.action_summary}</h4>
                    <p className="text-xs text-slate-400">{appr.action_reason}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => reviewApproval(appr.id, false, 'Rejected by sales manager in review center')}
                      className="flex items-center gap-1.5 px-4 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-xl text-xs font-bold transition"
                    >
                      <XCircle className="w-4 h-4" /> Reject
                    </button>
                    <button
                      onClick={() => reviewApproval(appr.id, true)}
                      className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-emerald-600/20"
                    >
                      <CheckCircle className="w-4 h-4" /> Approve & Execute
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-12 text-center text-slate-500 bg-slate-900/40 rounded-2xl border border-slate-800">
              <CheckCircle className="w-10 h-10 mx-auto text-emerald-400 mb-2 opacity-50" />
              <p className="font-semibold text-slate-400">Zero Pending Consequential Actions</p>
              <p className="text-xs text-slate-500">All agent proposals have been reviewed or executed under safety constraints.</p>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 6: MULTI-SOURCE INGESTION STUDIO (MODULE 1)               */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'ingestion' && (
        <div className="space-y-6">
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-400" />
              Multi-Source Customer Ingestion Studio
            </h2>
            <p className="text-xs text-slate-400">
              Ingest leads across Website, WhatsApp, Forms, Social Media, Calls, and Webhooks with automatic E.164 phone normalisation, identity matching & duplicate prevention.
            </p>

            <form onSubmit={handleIngest} className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">Ingestion Channel:</label>
                <select
                  value={ingestForm.channel}
                  onChange={(e) => setIngestForm({ ...ingestForm, channel: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                >
                  <option value="website">Website Inquiries</option>
                  <option value="whatsapp">WhatsApp Cloud API</option>
                  <option value="google_forms">Google Forms</option>
                  <option value="social_media">Social Media Leads</option>
                  <option value="voice_call">Voice Call Record</option>
                  <option value="manual">Manual Entry</option>
                  <option value="webhook">Webhook Integration</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">Contact Name / Lead Title:</label>
                <input
                  type="text"
                  required
                  value={ingestForm.title}
                  onChange={(e) => setIngestForm({ ...ingestForm, title: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">Email Address:</label>
                <input
                  type="email"
                  value={ingestForm.email}
                  onChange={(e) => setIngestForm({ ...ingestForm, email: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">Phone Number (Any format):</label>
                <input
                  type="text"
                  value={ingestForm.phone}
                  onChange={(e) => setIngestForm({ ...ingestForm, phone: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">Company Name:</label>
                <input
                  type="text"
                  value={ingestForm.company_name}
                  onChange={(e) => setIngestForm({ ...ingestForm, company_name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">Deal Value (₹):</label>
                <input
                  type="number"
                  value={ingestForm.deal_value}
                  onChange={(e) => setIngestForm({ ...ingestForm, deal_value: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-xs font-semibold text-slate-400 uppercase">Inquiry Content / Form Message:</label>
                <textarea
                  rows={2}
                  value={ingestForm.notes}
                  onChange={(e) => setIngestForm({ ...ingestForm, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-sm text-slate-200 mt-1"
                />
              </div>

              <div className="md:col-span-2 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition"
                >
                  Ingest & Process Data Stream
                </button>
              </div>
            </form>

            {ingestResult && (
              <div className="mt-4 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-2.5 py-0.5 rounded font-bold ${
                    ingestResult.is_duplicate ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                  }`}>
                    {ingestResult.is_duplicate ? `DUPLICATE DETECTED (${ingestResult.match_type})` : 'NEW LEAD CREATED'}
                  </span>
                  <span className="text-xs text-slate-400">Lead ID: {ingestResult.lead_id}</span>
                </div>
                <p className="text-xs text-slate-300">{ingestResult.message}</p>
                <div className="text-xs text-slate-500">
                  Normalised Phone: <span className="text-slate-300">{ingestResult.normalized_phone}</span> | Email: <span className="text-slate-300">{ingestResult.normalized_email}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 7: MODEL MONITORING & RETRAINING (MODULE 10)              */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'monitoring' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Model Performance & Monitoring Layer</h2>
              <p className="text-xs text-slate-400">Track drift, F1-scores, human approval rates, and trigger supervised periodic retraining</p>
            </div>
            <button
              onClick={triggerRetraining}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-indigo-600/20"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Trigger Supervised Retraining
            </button>
          </div>

          {monitoringData && (
            <div className="space-y-6">
              {/* Performance KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Accuracy</span>
                  <div className="text-2xl font-black text-white">{Math.round(monitoringData.performance_metrics?.accuracy * 100)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Precision</span>
                  <div className="text-2xl font-black text-blue-400">{Math.round(monitoringData.performance_metrics?.precision * 100)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Recall</span>
                  <div className="text-2xl font-black text-indigo-400">{Math.round(monitoringData.performance_metrics?.recall * 100)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">F1 Score</span>
                  <div className="text-2xl font-black text-emerald-400">{Math.round(monitoringData.performance_metrics?.f1_score * 100)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">ROC-AUC</span>
                  <div className="text-2xl font-black text-amber-400">{monitoringData.performance_metrics?.roc_auc}</div>
                </div>
              </div>

              {/* Agent & Human-in-the-Loop Telemetry */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Agent Human Approval Metrics</h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                      <div className="text-slate-400">Approval Rate:</div>
                      <div className="text-xl font-bold text-emerald-400">{monitoringData.agent_approval_metrics?.approval_rate_pct}%</div>
                    </div>
                    <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
                      <div className="text-slate-400">Pending Approvals:</div>
                      <div className="text-xl font-bold text-amber-400">{monitoringData.agent_approval_metrics?.pending_approvals}</div>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Active Champion Metadata</h3>
                  <div className="space-y-1 text-xs text-slate-400 bg-slate-950 p-3 rounded-xl border border-slate-800">
                    <div>Model Version: <span className="text-slate-200 font-mono font-semibold">{monitoringData.model_version}</span></div>
                    <div>Algorithm: <span className="text-slate-200 font-semibold">{monitoringData.model_algorithm}</span></div>
                    <div>Trained Samples: <span className="text-slate-200 font-semibold">{monitoringData.training_sample_count}</span></div>
                    <div>Last Calibrated: <span className="text-slate-200 font-semibold">{monitoringData.last_trained_at}</span></div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────── */}
      {/* TAB 8: AUDIT LOGS (MODULE 9)                                  */}
      {/* ────────────────────────────────────────────────────────────── */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center border-b border-slate-800 pb-3">
            <div>
              <h2 className="text-lg font-semibold text-white">Enterprise Tamper-Evident Audit Logs</h2>
              <p className="text-xs text-slate-400">Complete audit trail of security events, agent actions, approvals, and data streams</p>
            </div>
            <button
              onClick={loadAuditLogs}
              className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800">
                <tr>
                  <th className="p-3.5">Event Type</th>
                  <th className="p-3.5">Actor</th>
                  <th className="p-3.5">Target Entity</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-950">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-900/40 transition">
                    <td className="p-3.5 font-mono text-indigo-400 font-semibold">{log.event_type}</td>
                    <td className="p-3.5 text-slate-300">{log.actor}</td>
                    <td className="p-3.5 text-slate-400">{log.target_entity} {log.target_id ? `(${log.target_id.slice(0, 8)}...)` : ''}</td>
                    <td className="p-3.5">
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        log.status === 'SUCCESS' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}>
                        {log.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-500 font-mono">{log.timestamp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
