import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  BrainCircuit, ShieldCheck, Activity, Sparkles, AlertTriangle, CheckCircle, 
  XCircle, RefreshCw, Layers, MessageSquare, Zap, BarChart2, Eye, Database,
  ArrowUpRight, ArrowDownRight, UserCheck, Clock, Send, Play, Cpu
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend
} from 'recharts';
import PredictionFeedbackWidget from '../components/PredictionFeedbackWidget';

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
  const [modelComparison, setModelComparison] = useState(null);
  const [domainEvalLoading, setDomainEvalLoading] = useState(false);
  const [xaiData, setXaiData] = useState(null);
  const [convXaiData, setConvXaiData] = useState(null);
  const [decisionsData, setDecisionsData] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [monitoringData, setMonitoringData] = useState(null);
  const [retrainResult, setRetrainResult] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [interactions, setInteractions] = useState([]);

  // Conversation Intelligence test form
  const [testText, setTestText] = useState(
    "Customer: We really liked the product demo and need CRM automation to replace our spreadsheets.\nCustomer: However, our approved budget is $25,000 and we need sign-off from our VP of Sales before Q3 go-live.\nCustomer: Can you also share the contract and API webhook specs?"
  );
  const [sentimentModelMode, setSentimentModelMode] = useState('auto');
  const [sentimentBenchmark, setSentimentBenchmark] = useState(null);
  const [benchmarkLoading, setBenchmarkLoading] = useState(false);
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
      const [scoreRes, compRes, xaiRes] = await Promise.all([
        axios.get(`/api/intelligence/scoring/${lid}`),
        axios.get('/api/intelligence/scoring/models/comparison'),
        axios.get(`/api/intelligence/xai/conversion-explanation/${lid}`),
      ]);
      setScoringData(scoreRes.data);
      setModelComparison(compRes.data);
      setConvXaiData(xaiRes.data);
    } catch (e) {
      console.error(e);
      showToast('Error loading scoring data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const runDomainEvaluation = async () => {
    setDomainEvalLoading(true);
    try {
      const res = await axios.post('/api/intelligence/scoring/domain-evaluation');
      setModelComparison((prev) => ({
        ...(prev || {}),
        domain_generalization: res.data.domain_generalization,
      }));
      showToast('Leave-One-Domain-Out generalization evaluated across 4 domains!');
    } catch (e) {
      showToast('Domain generalization evaluation failed', 'error');
    } finally {
      setDomainEvalLoading(false);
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
      setRetrainResult(res.data);
      showToast(
        res.data.message || 'Candidate retraining evaluated!',
        res.data.promoted ? 'success' : 'info'
      );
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
        model_mode: sentimentModelMode,
      });
      setAnalysisResult(res.data);
      showToast('Conversation NLP, sentiment & BANT analysis complete!');
    } catch (e) {
      showToast('Analysis error', 'error');
    } finally {
      setLoading(false);
    }
  };

  const runSentimentBenchmark = async () => {
    setBenchmarkLoading(true);
    try {
      const res = await axios.get('/api/intelligence/conversation/model-comparison');
      setSentimentBenchmark(res.data);
      showToast('Macro-F1 benchmark computed across VADER vs Transformer');
    } catch (e) {
      showToast('Failed to compare sentiment models', 'error');
    } finally {
      setBenchmarkLoading(false);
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
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Output A: Calibrated Machine Learning Conversion Probability */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
                        <BarChart2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-white">A. Conversion Probability</h3>
                        <p className="text-xs text-slate-400">Calibrated ML Classification</p>
                      </div>
                    </div>
                    <span className="text-xs px-2.5 py-1 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono">
                      {scoringData.conversion_probability?.model_algorithm || 'CatBoost'}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-3 py-2">
                    <span className="text-4xl font-black tracking-tight text-blue-400">
                      {scoringData.conversion_probability?.conversion_probability}%
                    </span>
                    <span className={`text-[11px] px-2.5 py-1 rounded-full font-bold uppercase ${
                      scoringData.conversion_probability?.confidence_level === 'HIGH' ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' :
                      scoringData.conversion_probability?.confidence_level === 'MEDIUM' ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' :
                      'bg-slate-700/40 text-slate-300 border border-slate-600'
                    }`}>
                      {scoringData.conversion_probability?.confidence_level || 'MEDIUM'} CONFIDENCE
                    </span>
                  </div>

                  <div className="text-xs text-slate-400 space-y-1">
                    <div>Raw Score: <span className="text-slate-200 font-semibold">{scoringData.conversion_probability?.raw_probability}%</span> · Calibration: <span className="text-cyan-300 font-mono">{scoringData.conversion_probability?.calibration_method}</span></div>
                    <div>Certainty Index: <span className="text-slate-200 font-semibold">{scoringData.conversion_probability?.conversion_confidence}</span></div>
                  </div>

                  <div className="w-full bg-slate-950 rounded-full h-2.5 overflow-hidden border border-slate-800">
                    <div 
                      className="bg-blue-500 h-full rounded-full transition-all duration-500" 
                      style={{ width: `${scoringData.conversion_probability?.conversion_probability}%` }}
                    />
                  </div>

                  {/* Top SHAP Drivers Inline */}
                  {convXaiData && (
                    <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800/80 text-xs space-y-1.5">
                      <div className="font-semibold text-slate-300">Top Prediction Factors ({convXaiData.shap_engine}):</div>
                      {(convXaiData.positive_contributions || []).slice(0, 2).map((p, idx) => (
                        <div key={idx} className="flex justify-between text-emerald-300">
                          <span>+ {p.feature} ({p.value})</span>
                          <span className="font-mono font-bold">+{p.impact}%</span>
                        </div>
                      ))}
                      {(convXaiData.negative_contributions || []).slice(0, 2).map((n, idx) => (
                        <div key={idx} className="flex justify-between text-rose-300">
                          <span>- {n.feature} ({n.value})</span>
                          <span className="font-mono font-bold">{n.impact}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Output B: Lead Quality Score (Decoupled from Probability & Priority) */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-white">B. Lead Quality Score</h3>
                        <p className="text-xs text-slate-400">Profile Completeness & Data Fit</p>
                      </div>
                    </div>
                    <span className="text-xs px-3 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                      GRADE {scoringData.lead_quality?.quality_grade || 'B'}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-3 py-2">
                    <span className="text-4xl font-black tracking-tight text-emerald-400">
                      {scoringData.lead_quality?.quality_score ?? '--'}
                    </span>
                    <span className="text-xs text-slate-400">/ 100 Quality Index</span>
                  </div>

                  <div className="w-full bg-slate-950 rounded-full h-2.5 overflow-hidden border border-slate-800">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                      style={{ width: `${scoringData.lead_quality?.quality_score || 0}%` }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    {(scoringData.lead_quality?.factors || []).map((f, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs bg-slate-950 px-3 py-2 rounded-lg border border-slate-800/70">
                        <span className={f.status === 'present' ? 'text-slate-200' : 'text-slate-500'}>{f.factor}</span>
                        <span className={`font-mono font-bold ${f.status === 'present' ? 'text-emerald-400' : 'text-slate-600'}`}>
                          {f.status === 'present' ? `+${f.points}` : 'Missing'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Output C: Dynamic Lead Priority Scoring */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        <Zap className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-white">C. Dynamic Lead Priority</h3>
                        <p className="text-xs text-slate-400">Urgency, Recency & Intent Matrix</p>
                      </div>
                    </div>
                    <span className={`text-xs px-3 py-1 rounded-md font-bold uppercase tracking-wider ${
                      scoringData.dynamic_lead_priority?.priority_level === 'HIGH' ? 'bg-rose-500/20 border border-rose-500/40 text-rose-300' :
                      scoringData.dynamic_lead_priority?.priority_level === 'MEDIUM' ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300' :
                      'bg-slate-500/20 border border-slate-500/40 text-slate-300'
                    }`}>
                      {scoringData.dynamic_lead_priority?.priority_level}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-4 py-2">
                    <span className="text-4xl font-black tracking-tight text-amber-400">
                      {scoringData.dynamic_lead_priority?.priority_score}
                    </span>
                    <div className="text-xs text-slate-400 space-y-1">
                      <div>Urgency: <span className="text-amber-300 font-bold">{scoringData.dynamic_lead_priority?.urgency_level}</span></div>
                      <div>Conv. Weight: <span className="text-slate-200 font-semibold">{scoringData.dynamic_lead_priority?.breakdown?.conversion_probability_factor} pts</span></div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {scoringData.dynamic_lead_priority?.reasons?.slice(0, 4).map((r, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs bg-slate-950 p-2.5 rounded-lg border border-slate-800/70 text-slate-300">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Model Performance Comparison (LR vs RF vs CatBoost vs LightGBM) */}
              {modelComparison?.evaluations && (
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                    <div>
                      <h3 className="text-base font-semibold text-white">ML Model Comparison (Stratified 70/15/15 + 5-Fold CV)</h3>
                      <p className="text-xs text-slate-400">
                        Champion: <span className="text-cyan-300 font-semibold">{modelComparison.champion_model}</span> · Calibration: <span className="text-emerald-300 font-mono">{modelComparison.calibration_method}</span> · Data: <span className="text-slate-300">{modelComparison.data_origin}</span>
                      </p>
                    </div>
                    <div className="text-xs font-mono text-slate-400 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800">
                      Split: {modelComparison.split_summary?.train_rows} / {modelComparison.split_summary?.val_rows} / {modelComparison.split_summary?.test_rows} rows
                    </div>
                  </div>

                  {/* Chart + Full 10-Metric Table */}
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={Object.entries(modelComparison.evaluations).map(([model, m]) => ({
                          model: model.replace('_Baseline', ''),
                          Accuracy: m.accuracy,
                          F1: m.f1_score,
                          'ROC-AUC': m.roc_auc,
                          'PR-AUC': m.pr_auc,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="model" stroke="#94a3b8" fontSize={12} />
                        <YAxis domain={[0, 1]} stroke="#94a3b8" fontSize={12} />
                        <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }} />
                        <Legend />
                        <Bar dataKey="Accuracy" fill="#6366f1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="F1" fill="#10b981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="ROC-AUC" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="PR-AUC" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                        <tr>
                          <th className="p-3">Model</th>
                          <th className="p-3">Acc</th>
                          <th className="p-3">Prec</th>
                          <th className="p-3">Rec</th>
                          <th className="p-3">F1</th>
                          <th className="p-3">ROC-AUC</th>
                          <th className="p-3">PR-AUC</th>
                          <th className="p-3">Brier</th>
                          <th className="p-3">ECE</th>
                          <th className="p-3">Top-K</th>
                          <th className="p-3">NDCG@10</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 bg-slate-950/60">
                        {Object.entries(modelComparison.evaluations).map(([model, m]) => {
                          const isChamp = model === modelComparison.champion_model;
                          return (
                            <tr key={model} className={isChamp ? 'bg-indigo-500/10' : ''}>
                              <td className="p-3 font-semibold text-white">
                                {model} {isChamp && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300">CHAMPION</span>}
                              </td>
                              <td className="p-3 font-mono text-slate-300">{m.accuracy}</td>
                              <td className="p-3 font-mono text-slate-300">{m.precision}</td>
                              <td className="p-3 font-mono text-slate-300">{m.recall}</td>
                              <td className="p-3 font-mono text-emerald-300 font-bold">{m.f1_score}</td>
                              <td className="p-3 font-mono text-cyan-300 font-bold">{m.roc_auc}</td>
                              <td className="p-3 font-mono text-amber-300">{m.pr_auc}</td>
                              <td className="p-3 font-mono text-slate-300">{m.brier_score}</td>
                              <td className="p-3 font-mono text-slate-300">{m.ece}</td>
                              <td className="p-3 font-mono text-slate-300">{m.top_k_precision}</td>
                              <td className="p-3 font-mono text-slate-300">{m.ndcg_at_10}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Leave-One-Domain-Out Generalization Evaluation */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-semibold text-white">Leave-One-Domain-Out (LODO) Generalization</h3>
                    <p className="text-xs text-slate-400">Cross-industry transfer tested by holding out Education, Real Estate, Automobile & Financial Services</p>
                  </div>
                  <button
                    onClick={runDomainEvaluation}
                    disabled={domainEvalLoading}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${domainEvalLoading ? 'animate-spin' : ''}`} />
                    Run Domain Evaluation
                  </button>
                </div>

                {modelComparison?.domain_generalization?.length > 0 ? (
                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                        <tr>
                          <th className="p-3">Held-Out Domain</th>
                          <th className="p-3">In-Domain ROC-AUC</th>
                          <th className="p-3">Held-Out ROC-AUC</th>
                          <th className="p-3">Held-Out PR-AUC</th>
                          <th className="p-3">Held-Out F1</th>
                          <th className="p-3">Held-Out Brier</th>
                          <th className="p-3">AUC Shift</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 bg-slate-950/60">
                        {modelComparison.domain_generalization.map((row) => (
                          <tr key={row.held_out_domain}>
                            <td className="p-3 font-semibold text-white">{row.held_out_domain}</td>
                            <td className="p-3 font-mono text-indigo-300">{row.in_domain_roc_auc}</td>
                            <td className="p-3 font-mono text-cyan-300 font-bold">{row.held_out_roc_auc}</td>
                            <td className="p-3 font-mono text-amber-300">{row.held_out_pr_auc}</td>
                            <td className="p-3 font-mono text-emerald-300">{row.held_out_f1}</td>
                            <td className="p-3 font-mono text-slate-300">{row.held_out_brier}</td>
                            <td className="p-3 font-mono text-slate-400">{row.auc_drop > 0 ? `-${row.auc_drop}` : `+${Math.abs(row.auc_drop)}`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400">Click "Run Domain Evaluation" to execute leave-one-domain-out cross-industry benchmarks.</div>
                )}
              </div>

              {selectedLeadId && (
                <PredictionFeedbackWidget
                  leadId={selectedLeadId}
                  targetId={scoringData.conversion_probability?.model_version}
                  onSubmitted={() => loadScoring(selectedLeadId)}
                />
              )}
            </div>
          ) : (
            <div className="p-12 text-center text-slate-500 bg-slate-900/40 rounded-2xl border border-slate-800">
              Select an active lead above to view intelligent conversion prediction, lead quality, and dynamic priority.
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
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-indigo-400" />
                  Transformer Conversation Intelligence & BANT Extraction
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Combines Hugging Face RoBERTa/DistilBERT sentiment with VADER baseline, message-level sentiment trends, buying signals, objections, and explicit BANT extraction.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={sentimentModelMode}
                  onChange={(e) => setSentimentModelMode(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="auto">Engine: Transformer + VADER Baseline</option>
                  <option value="vader">Engine: VADER Baseline Only</option>
                </select>
                <button
                  onClick={runSentimentBenchmark}
                  disabled={benchmarkLoading}
                  className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition"
                >
                  <BarChart2 className="w-3.5 h-3.5 text-emerald-400" />
                  {benchmarkLoading ? 'Evaluating...' : 'Compare Macro-F1'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Multi-Turn Conversation Transcript (one message per line for timeline trend):
              </label>
              <textarea
                rows={4}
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
              Analyze Conversation & Extract BANT
            </button>
          </div>

          {sentimentBenchmark && (
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                    Sentiment Model Benchmark (Macro-F1 across {sentimentBenchmark.sample_count} labeled sales utterances)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Evaluates 3-class classification (POSITIVE / NEGATIVE / NEUTRAL) for VADER baseline vs Hugging Face Transformer
                  </p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold">
                  Winner: {sentimentBenchmark.winner}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-200">VADER Baseline</span>
                    <span className="text-sm font-mono font-bold text-indigo-400">
                      Macro-F1: {sentimentBenchmark.vader?.macro_f1}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Accuracy: {sentimentBenchmark.vader?.accuracy} · Pos F1: {sentimentBenchmark.vader?.per_class_f1?.POSITIVE} · Neg F1: {sentimentBenchmark.vader?.per_class_f1?.NEGATIVE} · Neu F1: {sentimentBenchmark.vader?.per_class_f1?.NEUTRAL}
                  </div>
                </div>

                <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-200">
                      Hugging Face Transformer
                    </span>
                    <span className="text-sm font-mono font-bold text-emerald-400">
                      {sentimentBenchmark.transformer?.available
                        ? `Macro-F1: ${sentimentBenchmark.transformer?.macro_f1}`
                        : 'Offline Fallback'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {sentimentBenchmark.transformer?.available
                      ? `Model: ${sentimentBenchmark.transformer?.model} · Accuracy: ${sentimentBenchmark.transformer?.accuracy}`
                      : sentimentBenchmark.transformer?.reason}
                  </div>
                </div>
              </div>
            </div>
          )}

          {analysisResult && (
            <>
              {/* BANT Extraction Grid */}
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                      Explicit BANT Qualification Extraction
                    </h3>
                    <p className="text-xs text-slate-400">
                      Strictly distinguishes customer-provided qualification facts from unprovided fields
                    </p>
                  </div>
                  <span className="text-xs px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                    Completeness: {analysisResult.bant_completeness?.provided_count ?? 0}/4 ({analysisResult.bant_completeness?.percentage ?? 0}%)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {['budget', 'authority', 'need', 'timeline'].map((dim) => {
                    const entry = analysisResult.bant?.[dim] || { status: 'not_provided', provided: false, summary: 'Not provided by customer' };
                    const isExtracted = Boolean(entry.provided);
                    return (
                      <div
                        key={dim}
                        className={`p-4 rounded-xl border space-y-2 ${
                          isExtracted
                            ? 'bg-emerald-950/20 border-emerald-500/40'
                            : 'bg-slate-950/60 border-dashed border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">{dim}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isExtracted
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {isExtracted ? 'Extracted' : 'Not Provided'}
                          </span>
                        </div>
                        <div className={`text-sm font-semibold ${isExtracted ? 'text-white' : 'text-slate-500 italic'}`}>
                          {isExtracted ? entry.value : 'Not provided by customer'}
                        </div>
                        {isExtracted && entry.evidence && (
                          <div className="text-[11px] text-slate-400 italic line-clamp-2">
                            "{entry.evidence}"
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Overall, Dual Engine Sentiment, Intent, Signals, Objections */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider border-b border-slate-800 pb-2">
                    Dual Sentiment & Signals
                  </h3>

                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Active Sentiment ({analysisResult.active_sentiment_engine}):</span>
                    <span className={`text-xs px-2.5 py-1 rounded-md font-bold ${
                      analysisResult.overall_sentiment === 'POSITIVE' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                      analysisResult.overall_sentiment === 'NEGATIVE' ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' :
                      'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    }`}>
                      {analysisResult.overall_sentiment} ({analysisResult.sentiment_score})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                      <div className="text-slate-400 text-[10px] uppercase">VADER Baseline</div>
                      <div className="font-semibold text-slate-200 mt-0.5">
                        {analysisResult.vader_baseline?.label} ({analysisResult.vader_baseline?.score})
                      </div>
                    </div>
                    <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                      <div className="text-slate-400 text-[10px] uppercase">Transformer</div>
                      <div className="font-semibold text-slate-200 mt-0.5">
                        {analysisResult.transformer_sentiment?.available
                          ? `${analysisResult.transformer_sentiment.label} (${analysisResult.transformer_sentiment.score})`
                          : 'Fallback Active'}
                      </div>
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-slate-400">Primary Customer Intent:</span>
                    <div className="mt-1 p-2.5 bg-slate-950 rounded-xl border border-slate-800 font-medium text-sm text-indigo-300">
                      {analysisResult.primary_intent}
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-slate-400">Buying Signals:</span>
                    <div className="mt-2 space-y-2">
                      {analysisResult.buying_signals?.length > 0 ? (
                        analysisResult.buying_signals.map((sig, i) => (
                          <div key={i} className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-300">
                            <span className="font-bold">[{sig.strength}] {sig.signal_type}</span>
                            <div className="text-[11px] text-slate-400 mt-0.5">"{sig.evidence}"</div>
                          </div>
                        ))
                      ) : (
                        <div className="text-xs text-slate-500">No explicit buying signals detected.</div>
                      )}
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

                {/* Message Timeline + Aspects + Next Best Action + Summary */}
                <div className="lg:col-span-2 space-y-6">
                  {/* Message-by-Message Sentiment Timeline */}
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
                        Message-by-Message Sentiment Timeline
                      </h3>
                      <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                        analysisResult.sentiment_trend?.direction === 'improving'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : analysisResult.sentiment_trend?.direction === 'declining'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-700 text-slate-300'
                      }`}>
                        Trend: {analysisResult.sentiment_trend?.direction || 'stable'} (slope {analysisResult.sentiment_trend?.slope ?? 0})
                      </span>
                    </div>

                    {analysisResult.message_timeline?.length > 0 && (
                      <>
                        <div className="h-48 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={analysisResult.message_timeline}>
                              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                              <XAxis dataKey="speaker" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                              <YAxis domain={[-1, 1]} tick={{ fontSize: 11, fill: '#94a3b8' }} />
                              <Tooltip />
                              <Legend />
                              <Line type="monotone" dataKey="sentiment_score" name="Active Score" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
                              <Line type="monotone" dataKey="vader_score" name="VADER Score" stroke="#6366f1" strokeWidth={1.8} strokeDasharray="4 4" />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>

                        <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                          {analysisResult.message_timeline.map((turn) => (
                            <div key={turn.index} className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 flex items-start justify-between gap-3 text-xs">
                              <div>
                                <span className="font-bold text-indigo-300">{turn.speaker}: </span>
                                <span className="text-slate-300">{turn.text}</span>
                              </div>
                              <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${
                                turn.sentiment_label === 'POSITIVE' ? 'bg-emerald-500/20 text-emerald-400' :
                                turn.sentiment_label === 'NEGATIVE' ? 'bg-rose-500/20 text-rose-400' :
                                'bg-amber-500/20 text-amber-300'
                              }`}>
                                {turn.sentiment_label} ({turn.sentiment_score})
                              </span>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Aspect-Based Sentiments & Recommended Action */}
                  <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                    <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider border-b border-slate-800 pb-2">
                      Aspect-Based Decomposition & AI Next Action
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

                    {analysisResult.recommended_next_action && (
                      <div className="p-4 bg-indigo-500/10 border border-indigo-500/30 rounded-xl space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                            Recommended Next Action
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200">
                            Urgency: {analysisResult.recommended_next_action.urgency}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-white">
                          {analysisResult.recommended_next_action.action}
                        </div>
                        <div className="text-xs text-slate-300">
                          {analysisResult.recommended_next_action.rationale}
                        </div>
                      </div>
                    )}

                    <div className="pt-1">
                      <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Conversation Executive Summary:</span>
                      <div className="mt-1.5 p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300 leading-relaxed">
                        {analysisResult.summary}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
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
                  <h3 className="font-semibold text-white">Conversion Probability SHAP Drivers</h3>
                  <p className="text-xs text-slate-400">
                    Engine: <span className="text-cyan-300 font-mono">{convXaiData?.shap_engine || 'SHAP TreeExplainer'}</span> · Calibration: <span className="text-emerald-300 font-mono">{convXaiData?.calibration_method || 'isotonic'}</span>
                  </p>
                </div>
                <span className="text-xs font-mono text-blue-400 text-sm font-bold">
                  {convXaiData?.conversion_probability}% ({convXaiData?.confidence_level || 'MEDIUM'})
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
              <h2 className="text-lg font-semibold text-white">Model Monitoring, Drift Detection & Promotion Gate</h2>
              <p className="text-xs text-slate-400">
                Tracks PSI & KS drift across incoming leads & prediction confidence, held-out promotion gates (ROC-AUC, F1, Brier), and lifecycle events
              </p>
            </div>
            <button
              onClick={triggerRetraining}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-indigo-600/20"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Train & Evaluate Candidate
            </button>
          </div>

          {retrainResult && (
            <div className={`rounded-2xl border p-4 space-y-2 ${
              retrainResult.promoted
                ? 'bg-emerald-950/30 border-emerald-500/40'
                : 'bg-amber-950/30 border-amber-500/40'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">
                  Promotion Gate Decision: {retrainResult.lifecycle_event}
                </span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                  retrainResult.promoted
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}>
                  {retrainResult.promoted ? 'Candidate Promoted' : 'Existing Champion Retained'}
                </span>
              </div>
              <p className="text-xs text-slate-300">{retrainResult.reason}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-2.5 bg-slate-950/70 rounded-xl border border-slate-800">
                  <div className="text-slate-400">Candidate ({retrainResult.candidate_version_tag}):</div>
                  <div className="font-mono text-slate-200 mt-0.5">
                    ROC-AUC {retrainResult.candidate_metrics?.roc_auc} · F1 {retrainResult.candidate_metrics?.f1_score} · Brier {retrainResult.candidate_metrics?.brier_score}
                  </div>
                </div>
                {retrainResult.active_metrics && (
                  <div className="p-2.5 bg-slate-950/70 rounded-xl border border-slate-800">
                    <div className="text-slate-400">Prior Active ({retrainResult.active_version_tag}):</div>
                    <div className="font-mono text-slate-200 mt-0.5">
                      ROC-AUC {retrainResult.active_metrics?.roc_auc} · F1 {retrainResult.active_metrics?.f1_score} · Brier {retrainResult.active_metrics?.brier_score}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {monitoringData && (
            <div className="space-y-6">
              {/* Performance KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-7 gap-3">
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Accuracy</span>
                  <div className="text-xl font-black text-white">{(monitoringData.performance_metrics?.accuracy * 100).toFixed(1)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Precision</span>
                  <div className="text-xl font-black text-blue-400">{(monitoringData.performance_metrics?.precision * 100).toFixed(1)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Recall</span>
                  <div className="text-xl font-black text-indigo-400">{(monitoringData.performance_metrics?.recall * 100).toFixed(1)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">F1 Score</span>
                  <div className="text-xl font-black text-emerald-400">{(monitoringData.performance_metrics?.f1_score * 100).toFixed(1)}%</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">ROC-AUC</span>
                  <div className="text-xl font-black text-amber-400">{monitoringData.performance_metrics?.roc_auc}</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">Brier Score</span>
                  <div className="text-xl font-black text-cyan-400">{monitoringData.performance_metrics?.brier_score ?? '—'}</div>
                </div>
                <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400">ECE</span>
                  <div className="text-xl font-black text-purple-400">{monitoringData.performance_metrics?.ece ?? '—'}</div>
                </div>
              </div>

              {/* Automated Drift Detection (PSI & KS) */}
              {monitoringData.drift_detection && (
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-white uppercase tracking-wider">
                        Automated Feature & Confidence Drift Detection (PSI & KS Test)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Compares training reference quantiles against live CRM leads & prediction probabilities (PSI ≥ 0.25 or KS p &lt; 0.01 signals drift)
                      </p>
                    </div>
                    <span className={`text-xs px-3 py-1 rounded-full font-bold ${
                      monitoringData.drift_detection.overall_drift_status === 'SIGNIFICANT_DRIFT'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                        : monitoringData.drift_detection.overall_drift_status === 'MODERATE_DRIFT'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    }`}>
                      Status: {monitoringData.drift_detection.overall_drift_status}
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                        <tr>
                          <th className="p-3">Monitored Stream</th>
                          <th className="p-3">Baseline N</th>
                          <th className="p-3">Current N</th>
                          <th className="p-3">PSI</th>
                          <th className="p-3">KS Stat</th>
                          <th className="p-3">KS p-value</th>
                          <th className="p-3">Severity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 bg-slate-950/60">
                        {(monitoringData.drift_detection.features || []).map((f) => (
                          <tr key={f.feature}>
                            <td className="p-3 font-semibold text-slate-200">{f.feature}</td>
                            <td className="p-3 font-mono text-slate-400">{f.baseline_count}</td>
                            <td className="p-3 font-mono text-slate-400">{f.current_count}</td>
                            <td className="p-3 font-mono font-bold text-indigo-300">{f.psi}</td>
                            <td className="p-3 font-mono text-cyan-300">{f.ks_statistic}</td>
                            <td className="p-3 font-mono text-slate-300">{f.ks_p_value}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                f.drift_severity === 'SIGNIFICANT' ? 'bg-rose-500/20 text-rose-300' :
                                f.drift_severity === 'MODERATE' ? 'bg-amber-500/20 text-amber-300' :
                                f.drift_severity === 'NONE' ? 'bg-emerald-500/20 text-emerald-300' :
                                'bg-slate-800 text-slate-400'
                              }`}>
                                {f.drift_severity}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Lifecycle Events & Metadata */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Model Lifecycle Events</h3>
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {(monitoringData.model_lifecycle_events || []).length > 0 ? (
                      monitoringData.model_lifecycle_events.map((ev) => (
                        <div key={ev.id} className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className={`font-bold px-2 py-0.5 rounded text-[10px] ${
                              ev.event_type === 'MODEL_PROMOTED' ? 'bg-emerald-500/20 text-emerald-300' :
                              ev.event_type === 'RETAINED_EXISTING' ? 'bg-amber-500/20 text-amber-300' :
                              'bg-indigo-500/20 text-indigo-300'
                            }`}>
                              {ev.event_type}
                            </span>
                            <span className="text-[10px] text-slate-500">{new Date(ev.timestamp).toLocaleString()}</span>
                          </div>
                          {ev.action_details?.reason && (
                            <div className="text-[11px] text-slate-300">{ev.action_details.reason}</div>
                          )}
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-slate-500">No retraining lifecycle events recorded yet. Click "Train & Evaluate Candidate" above to run the promotion gate.</div>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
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
