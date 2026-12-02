import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { ThumbsUp, ThumbsDown, CheckCircle2, AlertCircle, Send, History } from 'lucide-react';

export default function PredictionFeedbackWidget({
  leadId,
  targetId = null,
  theme = 'dark',
  onSubmitted = null,
}) {
  const [verdict, setVerdict] = useState(null); // 'accurate' | 'incorrect'
  const [actualOutcome, setActualOutcome] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [history, setHistory] = useState([]);

  const isLight = theme === 'light';

  const loadHistory = useCallback(async () => {
    if (!leadId) return;
    try {
      const token = localStorage.getItem('voiceiq_token');
      const res = await axios.get(`/api/intelligence/feedback?lead_id=${leadId}&limit=10`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      setHistory(res.data?.feedback || []);
    } catch (err) {
      console.warn('Could not load feedback history:', err);
    }
  }, [leadId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!leadId || (!verdict && !actualOutcome && !comment.trim())) return;

    setSubmitting(true);
    setStatusMsg(null);
    try {
      const token = localStorage.getItem('voiceiq_token');
      const feedbackType = actualOutcome && verdict !== 'accurate'
        ? 'PRIORITY_CORRECTION'
        : 'PREDICTION_ACCURACY';
      const rating = verdict === 'accurate' ? 5 : verdict === 'incorrect' ? 1 : 3;

      await axios.post(
        '/api/intelligence/feedback',
        {
          lead_id: leadId,
          feedback_type: feedbackType,
          target_id: targetId || undefined,
          rating,
          actual_outcome: actualOutcome || undefined,
          comment: comment.trim() || undefined,
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      );

      setStatusMsg({ type: 'success', text: 'Feedback saved and associated with prediction.' });
      setComment('');
      setVerdict(null);
      setActualOutcome('');
      await loadHistory();
      if (onSubmitted) onSubmitted();
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to submit prediction feedback.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={
        isLight
          ? 'rounded-2xl border p-4 space-y-3'
          : 'bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4'
      }
      style={
        isLight
          ? { background: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)', marginTop: 24 }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3
            className={isLight ? 'text-xs font-extrabold uppercase tracking-wider' : 'text-base font-semibold text-white'}
            style={isLight ? { color: 'var(--text-muted)' } : undefined}
          >
            Prediction Feedback & Outcome Calibration
          </h3>
          <p className={isLight ? 'text-xs mt-0.5' : 'text-xs text-slate-400 mt-0.5'} style={isLight ? { color: 'var(--text-muted)' } : undefined}>
            Confirm accuracy, flag miscalibrated scores, or record true outcome
          </p>
        </div>
        {targetId && (
          <span className={isLight ? 'text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-50 text-indigo-700' : 'text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300'}>
            {String(targetId).slice(0, 22)}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setVerdict('accurate')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
              verdict === 'accurate'
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                : isLight
                ? 'bg-white border-slate-200 text-slate-700 hover:bg-emerald-50'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-emerald-500/50'
            }`}
          >
            <ThumbsUp className="w-3.5 h-3.5" />
            Confirm Accurate
          </button>

          <button
            type="button"
            onClick={() => setVerdict('incorrect')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
              verdict === 'incorrect'
                ? 'bg-rose-500/20 border-rose-500 text-rose-400'
                : isLight
                ? 'bg-white border-slate-200 text-slate-700 hover:bg-rose-50'
                : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-rose-500/50'
            }`}
          >
            <ThumbsDown className="w-3.5 h-3.5" />
            Mark Incorrect
          </button>

          <select
            value={actualOutcome}
            onChange={(e) => setActualOutcome(e.target.value)}
            className={
              isLight
                ? 'px-3 py-1.5 rounded-xl text-xs border border-slate-200 bg-white text-slate-800'
                : 'px-3 py-1.5 rounded-xl text-xs border border-slate-800 bg-slate-950 text-slate-200'
            }
          >
            <option value="">Correct Lead Outcome (optional)...</option>
            <option value="won">Actual Outcome: WON</option>
            <option value="lost">Actual Outcome: LOST</option>
            <option value="qualified">Actual Outcome: QUALIFIED</option>
            <option value="disqualified">Actual Outcome: DISQUALIFIED</option>
          </select>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional context (e.g., pricing mismatch or confirmed budget)..."
            className={
              isLight
                ? 'flex-1 px-3 py-2 rounded-xl text-xs border border-slate-200 bg-white text-slate-800'
                : 'flex-1 px-3 py-2 rounded-xl text-xs border border-slate-800 bg-slate-950 text-slate-200 focus:outline-none focus:border-indigo-500'
            }
          />
          <button
            type="submit"
            disabled={submitting || (!verdict && !actualOutcome && !comment.trim())}
            className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Saving...' : 'Submit'}
          </button>
        </div>

        {statusMsg && (
          <div
            className={`flex items-center gap-1.5 text-xs ${
              statusMsg.type === 'success' ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {statusMsg.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
            {statusMsg.text}
          </div>
        )}
      </form>

      {history.length > 0 && (
        <div className="pt-2 space-y-1.5">
          <div className={isLight ? 'text-[11px] font-bold flex items-center gap-1 text-slate-500' : 'text-[11px] font-bold flex items-center gap-1 text-slate-400'}>
            <History className="w-3 h-3" /> Feedback History ({history.length})
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {history.map((item) => (
              <div
                key={item.id}
                className={
                  isLight
                    ? 'p-2 rounded-lg bg-white border border-slate-200 text-xs flex justify-between gap-2'
                    : 'p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs flex justify-between gap-2'
                }
              >
                <div>
                  <span className="font-semibold">{item.feedback_type}</span>
                  {item.actual_outcome && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-400 text-[10px] font-bold uppercase">
                      Outcome: {item.actual_outcome}
                    </span>
                  )}
                  {item.comment && <div className="text-[11px] opacity-75 mt-0.5">{item.comment}</div>}
                </div>
                <div className="text-[10px] opacity-60 shrink-0 text-right">
                  <div>{item.rating ? `Rating ${item.rating}/5` : ''}</div>
                  <div>{new Date(item.created_at).toLocaleDateString()}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
