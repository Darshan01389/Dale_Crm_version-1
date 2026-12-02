import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { TrendingUp, AlertTriangle, CheckCircle2, RefreshCw, Activity } from 'lucide-react';

const formatCurrency = (val) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const num = Number(val);
  if (num >= 10000000) return `₹${(num / 10000000).toFixed(2)}Cr`;
  if (num >= 100000) return `₹${(num / 100000).toFixed(2)}L`;
  if (num >= 1000) return `₹${(num / 1000).toFixed(1)}K`;
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
};

const Forecast = () => {
  const [horizon, setHorizon] = useState(6);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchForecast = useCallback(async (months) => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('voiceiq_token');
      const res = await axios.get(`/api/analytics/forecast?horizon_months=${months}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setData(res.data);
    } catch (err) {
      console.error('Error fetching forecast:', err);
      setError(err.response?.data?.detail || 'Failed to load sales forecast.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchForecast(horizon);
  }, [horizon, fetchForecast]);

  if (loading) {
    return (
      <div style={{ padding: 40, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <RefreshCw size={18} className="animate-spin" />
        Running 6-fold rolling-origin forecast models...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ padding: 40 }}>
        <div className="card" style={{ padding: 24, borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <div style={{ fontWeight: 700, color: '#EF4444', marginBottom: 6 }}>Forecast Unavailable</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>{error || 'No response from forecast API.'}</div>
          <button
            onClick={() => fetchForecast(horizon)}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              background: 'var(--primary)',
              color: 'white',
              border: 'none',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const isReady = data.status === 'ready';
  const combinedSeries = [
    ...(data.historical_revenue || []).map((h) => ({
      month: h.month,
      actual: h.actual_revenue,
      predicted: null,
      lower: null,
      upper: null,
      dealCount: h.deal_count,
    })),
    ...(data.monthly_forecast || []).map((f) => ({
      month: f.month,
      actual: null,
      predicted: f.predicted_revenue,
      lower: f.lower_bound,
      upper: f.upper_bound,
    })),
  ];

  const evalRows = Object.entries(data.model_evaluation || {}).sort(
    (a, b) => (a[1]?.rmse ?? Infinity) - (b[1]?.rmse ?? Infinity)
  );
  const selectedMetrics = data.selected_model ? data.model_evaluation?.[data.selected_model] : null;

  return (
    <div style={{ height: '100%', overflowY: 'auto', background: 'var(--bg)', padding: 40 }} className="custom-scroll animate-in">
      <div style={{ maxWidth: 1120, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 32, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 className="text-h1" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
              <TrendingUp size={26} color="var(--primary)" />
              ML Revenue Forecast
            </h1>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
              Rolling-origin cross-validated time-series & regression pipeline (Moving Average, Exponential Smoothing, Random Forest, LightGBM)
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {[3, 6, 12].map((m) => (
              <button
                key={m}
                onClick={() => setHorizon(m)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  background: horizon === m ? 'var(--primary)' : 'var(--bg-surface)',
                  color: horizon === m ? 'white' : 'var(--text-muted)',
                }}
              >
                {m} Months
              </button>
            ))}
          </div>
        </div>

        {/* Insufficient data banner */}
        {!isReady && (
          <div
            className="card"
            style={{
              padding: 20,
              marginBottom: 24,
              border: '1px solid rgba(245, 158, 11, 0.35)',
              background: 'rgba(245, 158, 11, 0.08)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
            }}
          >
            <AlertTriangle size={22} color="#D97706" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 4 }}>
                Insufficient Historical Deal Data for Multi-Fold Forecasting
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                {data.message} Only verified closed-won and pipeline figures from your database are displayed below—no synthetic projections are shown.
              </div>
            </div>
          </div>
        )}

        {/* Top KPI Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 28 }}>
          <div className="card" style={{ padding: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: 6 }}>
              {isReady ? `PREDICTED REVENUE (${horizon}M)` : 'HISTORICAL WON REVENUE'}
            </div>
            <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--primary)', marginBottom: 4 }}>
              {isReady ? formatCurrency(data.predicted_revenue) : formatCurrency(data.total_historical_revenue)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {data.historical_months_count} historical month(s) in database
            </div>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: 6 }}>
              {isReady ? '80% CONFIDENCE RANGE' : 'OPEN PIPELINE VALUE'}
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--success)', marginBottom: 4 }}>
              {isReady && data.confidence_interval
                ? `${formatCurrency(data.confidence_interval.lower_total)} – ${formatCurrency(data.confidence_interval.upper_total)}`
                : formatCurrency(data.open_pipeline_value)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {isReady ? `Empirical residual SD: ${formatCurrency(data.confidence_interval?.residual_std)}` : `${data.open_deals_count} active open deals`}
            </div>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: 6 }}>
              WEIGHTED OPEN PIPELINE
            </div>
            <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>
              {formatCurrency(data.weighted_pipeline_value)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Across {data.open_deals_count} open deals ({formatCurrency(data.open_pipeline_value)} gross)
            </div>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '0.05em', marginBottom: 6 }}>
              SELECTED MODEL
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: isReady ? '#4338CA' : 'var(--text-muted)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              {isReady ? <CheckCircle2 size={18} color="#10B981" /> : <Activity size={18} />}
              {data.selected_model || 'Awaiting 10+ Months'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {selectedMetrics
                ? `RMSE: ${formatCurrency(selectedMetrics.rmse)} · MAPE: ${selectedMetrics.mape}%`
                : `Requires ${data.minimum_required_months} continuous months`}
            </div>
          </div>
        </div>

        {/* Historical & Projected Revenue Chart */}
        <div className="card" style={{ padding: 28, marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
            <div>
              <h3 className="text-h3" style={{ margin: 0 }}>
                {isReady ? 'Historical Revenue & ML Projection' : 'Observed Monthly Won Revenue'}
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {isReady
                  ? 'Solid bars represent closed-won historical revenue; dashed line & shaded band show out-of-sample projection'
                  : 'Monthly closed-won deal totals currently recorded in CRM'}
              </div>
            </div>
          </div>

          {combinedSeries.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              No closed-won deal revenue recorded yet.
            </div>
          ) : (
            <div style={{ width: '100%', height: 320 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={combinedSeries} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis tickFormatter={formatCurrency} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} width={76} />
                  <Tooltip formatter={(val) => formatCurrency(val)} />
                  <Legend />
                  <Bar dataKey="actual" name="Actual Won Revenue" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                  {isReady && (
                    <>
                      <Area
                        type="monotone"
                        dataKey="upper"
                        name="80% Upper Bound"
                        stroke="#10B981"
                        strokeDasharray="3 3"
                        fill="rgba(16, 185, 129, 0.12)"
                      />
                      <Area
                        type="monotone"
                        dataKey="lower"
                        name="80% Lower Bound"
                        stroke="#F59E0B"
                        strokeDasharray="3 3"
                        fill="rgba(245, 158, 11, 0.06)"
                      />
                      <Line
                        type="monotone"
                        dataKey="predicted"
                        name="Forecasted Revenue"
                        stroke="#10B981"
                        strokeWidth={3}
                        dot={{ r: 4 }}
                      />
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Validation & Model Comparison Grid */}
        {isReady && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 24 }}>
            {/* Actual vs Predicted Backtest */}
            <div className="card" style={{ padding: 24 }}>
              <h3 className="text-h3" style={{ margin: '0 0 6px 0' }}>Actual vs Predicted (6-Fold Validation)</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
                Out-of-sample rolling-origin comparison for {data.selected_model} (zero future leakage)
              </div>
              <div style={{ width: '100%', height: 260 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.actual_vs_predicted || []} margin={{ top: 10, right: 10, left: 0, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tickFormatter={formatCurrency} tick={{ fontSize: 11 }} width={70} />
                    <Tooltip formatter={(val) => formatCurrency(val)} />
                    <Legend />
                    <Bar dataKey="actual" name="Actual" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="predicted" name="Predicted" fill="#10B981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 4-Model Evaluation Table */}
            <div className="card" style={{ padding: 24 }}>
              <h3 className="text-h3" style={{ margin: '0 0 6px 0' }}>Forecasting Model Comparison</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>
                Lowest rolling-origin RMSE selects the production forecasting model automatically
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                      <th style={{ padding: '10px 8px' }}>Model</th>
                      <th style={{ padding: '10px 8px' }}>MAE</th>
                      <th style={{ padding: '10px 8px' }}>RMSE</th>
                      <th style={{ padding: '10px 8px' }}>MAPE</th>
                      <th style={{ padding: '10px 8px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evalRows.map(([name, m]) => {
                      const isWinner = name === data.selected_model;
                      return (
                        <tr
                          key={name}
                          style={{
                            borderBottom: '1px solid var(--border)',
                            background: isWinner ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '10px 8px', fontWeight: isWinner ? 700 : 500 }}>{name}</td>
                          <td style={{ padding: '10px 8px' }}>{formatCurrency(m.mae)}</td>
                          <td style={{ padding: '10px 8px' }}>{formatCurrency(m.rmse)}</td>
                          <td style={{ padding: '10px 8px' }}>{m.mape}%</td>
                          <td style={{ padding: '10px 8px' }}>
                            {isWinner ? (
                              <span
                                style={{
                                  padding: '3px 8px',
                                  borderRadius: 999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                  background: 'rgba(16, 185, 129, 0.16)',
                                  color: '#047857',
                                }}
                              >
                                Selected
                              </span>
                            ) : (
                              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Evaluated</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Monthly Forecast Table */}
        {isReady && (data.monthly_forecast || []).length > 0 && (
          <div className="card" style={{ padding: 24 }}>
            <h3 className="text-h3" style={{ margin: '0 0 14px 0' }}>Monthly Forecast Breakdown ({horizon}-Month Horizon)</h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '8px 10px' }}>Month</th>
                    <th style={{ padding: '8px 10px' }}>Predicted Revenue</th>
                    <th style={{ padding: '8px 10px' }}>80% Lower Bound</th>
                    <th style={{ padding: '8px 10px' }}>80% Upper Bound</th>
                  </tr>
                </thead>
                <tbody>
                  {data.monthly_forecast.map((row) => (
                    <tr key={row.month} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 10px', fontWeight: 600 }}>{row.month}</td>
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: 'var(--primary)' }}>
                        {formatCurrency(row.predicted_revenue)}
                      </td>
                      <td style={{ padding: '8px 10px', color: 'var(--text-muted)' }}>{formatCurrency(row.lower_bound)}</td>
                      <td style={{ padding: '8px 10px', color: 'var(--text-muted)' }}>{formatCurrency(row.upper_bound)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Forecast;
