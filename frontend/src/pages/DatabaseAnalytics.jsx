import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Database, Server, Table2, HardDrive, RefreshCw, Play, CheckCircle2, AlertTriangle } from 'lucide-react';

export default function DatabaseAnalytics() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedQueryId, setSelectedQueryId] = useState('lead_funnel_by_stage');
  const [queryResult, setQueryResult] = useState(null);
  const [queryLoading, setQueryLoading] = useState(false);
  const [error, setError] = useState(null);

  const authHeaders = () => {
    const token = localStorage.getItem('voiceiq_token');
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  };

  const runSafeQuery = useCallback(async (qid) => {
    setQueryLoading(true);
    try {
      const res = await axios.get(`/api/system/db-analytics/query?query_id=${encodeURIComponent(qid)}`, {
        headers: authHeaders(),
      });
      setQueryResult(res.data);
    } catch (err) {
      console.error('Query execution error:', err);
    } finally {
      setQueryLoading(false);
    }
  }, []);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get('/api/system/db-analytics', { headers: authHeaders() });
      setData(res.data);
      const defaultQid = res.data?.available_queries?.[0]?.id || 'lead_funnel_by_stage';
      setSelectedQueryId(defaultQid);
      await runSafeQuery(defaultQid);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load Database & Query Analytics.');
    } finally {
      setLoading(false);
    }
  }, [runSafeQuery]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) {
    return (
      <div style={{ padding: 40, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 10 }}>
        <RefreshCw size={18} className="animate-spin" />
        Inspecting PostgreSQL catalog, storage & ingestion statistics...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div style={{ padding: 40 }}>
        <div className="card" style={{ padding: 24, borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <div style={{ fontWeight: 700, color: '#EF4444', marginBottom: 6 }}>Database Analytics Unavailable</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{error}</div>
        </div>
      </div>
    );
  }

  const ov = data.overview || {};
  const ing = data.ingestion_stats || {};
  const topTables = (data.table_stats || []).slice(0, 12);

  // Pick numeric metric key for query visualization
  const queryNumericKey = queryResult?.columns?.find((c) => c !== queryResult.columns[0]) || null;
  const queryLabelKey = queryResult?.columns?.[0] || null;

  return (
    <div style={{ padding: 36, maxWidth: 1200, margin: '0 auto', height: '100%', overflowY: 'auto' }} className="custom-scroll">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="text-h1" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <Database size={26} color="var(--primary)" />
            Database & Query Analytics
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            Production PostgreSQL telemetry, table-level storage metrics, ingestion throughput, and safe allowlisted analytics queries
          </div>
        </div>
        <button
          onClick={loadAnalytics}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            color: 'var(--text)',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <RefreshCw size={15} /> Refresh Telemetry
        </button>
      </div>

      {/* PostgreSQL Status Banner */}
      <div
        className="card"
        style={{
          padding: 18,
          marginBottom: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          border: ov.connection_status === 'Connected' ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)',
          background: ov.connection_status === 'Connected' ? 'rgba(16, 185, 129, 0.06)' : 'rgba(239, 68, 68, 0.06)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {ov.connection_status === 'Connected' ? <CheckCircle2 size={22} color="#10B981" /> : <AlertTriangle size={22} color="#EF4444" />}
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              {ov.is_postgresql ? 'PostgreSQL Primary Database' : `Database (${ov.dialect})`}: {ov.connection_status} ({ov.latency_ms} ms)
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              DB: <strong>{ov.database_name}</strong> · Host: {ov.host} · Engine: {ov.server_version}
            </div>
          </div>
        </div>
        <span style={{ padding: '4px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          {ov.dialect?.toUpperCase()} PRIMARY
        </span>
      </div>

      {/* Overview KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 14, marginBottom: 24 }}>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Table2 size={14} /> TOTAL TABLES
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }}>{ov.total_tables}</div>
        </div>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Server size={14} /> TOTAL RECORDS
          </div>
          <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4, color: 'var(--primary)' }}>
            {(ov.total_records || 0).toLocaleString()}
          </div>
        </div>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <HardDrive size={14} /> DATABASE STORAGE
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4, color: '#10B981' }}>{ov.storage_formatted}</div>
        </div>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>INGESTED LEADS / SOURCES</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 4 }}>
            {ing.total_leads} <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>/ {ing.connected_sources} sources</span>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
        {/* Table Record Distribution Chart */}
        <div className="card" style={{ padding: 24 }}>
          <h3 className="text-h3" style={{ margin: '0 0 4px 0' }}>Top Database Tables by Record Count</h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>Live catalog counts across CRM tables</div>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topTables} margin={{ top: 10, right: 10, left: 0, bottom: 45 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="table_name" angle={-30} textAnchor="end" interval={0} tick={{ fontSize: 10 }} height={60} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="row_count" name="Rows" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Ingestion by Source & Channel */}
        <div className="card" style={{ padding: 24 }}>
          <h3 className="text-h3" style={{ margin: '0 0 4px 0' }}>Ingestion Statistics by Source</h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            Total interactions: {ing.total_interactions} · Rejected queue pending: {ing.rejected_pending}
          </div>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ing.leads_by_source || []} margin={{ top: 10, right: 10, left: 0, bottom: 30 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="source" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="count" name="Leads Ingested" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Predefined Safe Query Analytics Section */}
      <div className="card" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <h3 className="text-h3" style={{ margin: 0 }}>Safe Predefined Query Analytics</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Execute curated, parameter-safe read-only analytical queries (unrestricted arbitrary SQL is blocked)
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              value={selectedQueryId}
              onChange={(e) => {
                setSelectedQueryId(e.target.value);
                runSafeQuery(e.target.value);
              }}
              style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
            >
              {(data.available_queries || []).map((q) => (
                <option key={q.id} value={q.id}>{q.label}</option>
              ))}
            </select>
            <button
              onClick={() => runSafeQuery(selectedQueryId)}
              disabled={queryLoading}
              className="btn-primary"
              style={{ padding: '8px 14px', borderRadius: 8, fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Play size={13} /> Run Query
            </button>
          </div>
        </div>

        {queryResult && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
            <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-subtle)', textAlign: 'left' }}>
                    {queryResult.columns.map((col) => (
                      <th key={col} style={{ padding: '10px 12px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {queryResult.rows.length === 0 ? (
                    <tr>
                      <td colSpan={queryResult.columns.length} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                        No rows returned.
                      </td>
                    </tr>
                  ) : (
                    queryResult.rows.map((row, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                        {queryResult.columns.map((col) => (
                          <td key={col} style={{ padding: '9px 12px', fontWeight: col === queryLabelKey ? 700 : 500 }}>
                            {row[col]}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {queryLabelKey && queryNumericKey && queryResult.rows.length > 0 && (
              <div style={{ width: '100%', height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={queryResult.rows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey={queryLabelKey} tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey={queryNumericKey} fill="#4F46E5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full Table-Level Storage Inventory */}
      <div className="card" style={{ padding: 24 }}>
        <h3 className="text-h3" style={{ margin: '0 0 12px 0' }}>Table-Level Storage & Row Counts ({ov.total_tables} Tables)</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)' }}>
                <th style={{ padding: '9px 10px' }}>Table Name</th>
                <th style={{ padding: '9px 10px' }}>Exact Row Count</th>
                <th style={{ padding: '9px 10px' }}>Total Size</th>
                <th style={{ padding: '9px 10px' }}>Heap Size</th>
                <th style={{ padding: '9px 10px' }}>Index Size</th>
              </tr>
            </thead>
            <tbody>
              {(data.table_stats || []).map((t) => (
                <tr key={t.table_name} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 600 }}>{t.table_name}</td>
                  <td style={{ padding: '8px 10px', fontWeight: 700, color: 'var(--primary)' }}>{t.row_count.toLocaleString()}</td>
                  <td style={{ padding: '8px 10px' }}>{t.total_size}</td>
                  <td style={{ padding: '8px 10px', color: 'var(--text-muted)' }}>{t.table_size}</td>
                  <td style={{ padding: '8px 10px', color: 'var(--text-muted)' }}>{t.index_size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
