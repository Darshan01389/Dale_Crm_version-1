import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  Edit3,
  UploadCloud,
  XCircle,
  History,
  AlertTriangle,
} from 'lucide-react';

export default function DataQualityRejectedLeads() {
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [reasonFilter, setReasonFilter] = useState('');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [editFields, setEditFields] = useState({});
  const [overrideDuplicate, setOverrideDuplicate] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('voiceiq_token');
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (reasonFilter) params.set('reason', reasonFilter);
      const res = await axios.get(`/api/intelligence/rejected-leads?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      setRecords(res.data?.records || []);
      setStats(res.data?.stats || null);
    } catch (err) {
      console.error('Failed to load rejected leads:', err);
      showToast('Could not fetch rejected leads queue.', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, reasonFilter]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const openEditor = (rec) => {
    setSelectedRecord(rec);
    const raw = rec.raw_payload || {};
    setEditFields({
      title: raw.title || raw.name || '',
      email: raw.email || '',
      phone: raw.phone || '',
      company_name: raw.company_name || raw.company || '',
      deal_value: raw.deal_value ?? '',
      notes: raw.notes || raw.message || '',
    });
    setOverrideDuplicate(false);
  };

  const getTokenHeaders = () => {
    const token = localStorage.getItem('voiceiq_token');
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  };

  const handleSaveAndRevalidate = async () => {
    if (!selectedRecord) return;
    setActionBusy(true);
    try {
      const cleaned = {
        ...editFields,
        deal_value: editFields.deal_value === '' ? null : Number(editFields.deal_value),
      };
      await axios.patch(
        `/api/intelligence/rejected-leads/${selectedRecord.id}`,
        { updated_payload: cleaned },
        { headers: getTokenHeaders() }
      );
      const valRes = await axios.post(
        `/api/intelligence/rejected-leads/${selectedRecord.id}/revalidate`,
        null,
        { headers: getTokenHeaders() }
      );
      setSelectedRecord(valRes.data);
      showToast(valRes.data.is_valid ? 'Validation passed! Ready to re-ingest.' : 'Saved changes; review remaining validation errors.', valRes.data.is_valid ? 'success' : 'error');
      await loadQueue();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Update failed.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReingest = async () => {
    if (!selectedRecord) return;
    setActionBusy(true);
    try {
      const cleaned = {
        ...editFields,
        deal_value: editFields.deal_value === '' ? null : Number(editFields.deal_value),
      };
      await axios.patch(
        `/api/intelligence/rejected-leads/${selectedRecord.id}`,
        { updated_payload: cleaned },
        { headers: getTokenHeaders() }
      );
      const res = await axios.post(
        `/api/intelligence/rejected-leads/${selectedRecord.id}/reingest?override_duplicate=${overrideDuplicate}`,
        null,
        { headers: getTokenHeaders() }
      );
      if (res.data?.success) {
        showToast(`Re-ingested successfully as Lead ${res.data.lead_id}`);
        setSelectedRecord(null);
      } else {
        setSelectedRecord(res.data?.record || selectedRecord);
        showToast((res.data?.errors || ['Re-ingestion blocked by validation rules.']).join(' '), 'error');
      }
      await loadQueue();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Re-ingestion failed.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleDismiss = async (recId) => {
    try {
      await axios.post(`/api/intelligence/rejected-leads/${recId}/dismiss`, null, {
        headers: getTokenHeaders(),
      });
      showToast('Record dismissed with audit trail.');
      if (selectedRecord?.id === recId) setSelectedRecord(null);
      await loadQueue();
    } catch (err) {
      showToast('Failed to dismiss record.', 'error');
    }
  };

  return (
    <div style={{ padding: 36, maxWidth: 1200, margin: '0 auto', height: '100%', overflowY: 'auto' }} className="custom-scroll">
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            zIndex: 60,
            padding: '12px 18px',
            borderRadius: 10,
            background: toast.type === 'error' ? '#DC2626' : '#059669',
            color: 'white',
            fontWeight: 600,
            fontSize: 13,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="text-h1" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldAlert size={26} color="#F59E0B" />
            Data Quality & Rejected Leads
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            Quarantined records across all ingestion channels — inspect errors, repair fields, revalidate, and re-ingest with full audit history
          </div>
        </div>
        <button
          onClick={loadQueue}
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
          <RefreshCw size={15} />
          Refresh Queue
        </button>
      </div>

      {/* KPI Cards */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, marginBottom: 24 }}>
          <div className="card" style={{ padding: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>TOTAL QUARANTINED</div>
            <div style={{ fontSize: 26, fontWeight: 900 }}>{stats.total}</div>
          </div>
          <div className="card" style={{ padding: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>PENDING REVIEW</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: '#F59E0B' }}>{stats.pending}</div>
          </div>
          <div className="card" style={{ padding: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>MISSING FIELDS</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: '#EF4444' }}>{stats.by_reason?.missing_required_fields || 0}</div>
          </div>
          <div className="card" style={{ padding: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>DUPLICATES</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: '#6366F1' }}>{stats.by_reason?.duplicate || 0}</div>
          </div>
          <div className="card" style={{ padding: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-muted)' }}>RE-INGESTED</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: '#10B981' }}>{stats.reingested}</div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="card" style={{ padding: 16, marginBottom: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
        >
          <option value="">All Statuses</option>
          <option value="PENDING">Pending</option>
          <option value="CORRECTED">Corrected (Ready)</option>
          <option value="REINGESTED">Re-ingested</option>
          <option value="DISMISSED">Dismissed</option>
        </select>

        <select
          value={reasonFilter}
          onChange={(e) => setReasonFilter(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
        >
          <option value="">All Rejection Reasons</option>
          <option value="missing_required_fields">Missing Required Fields</option>
          <option value="invalid_format">Invalid Format</option>
          <option value="duplicate">Duplicate Record</option>
          <option value="schema_validation_error">Domain Schema Violation</option>
        </select>
      </div>

      {/* Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>Loading quarantined records...</div>
        ) : records.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
            <CheckCircle2 size={32} color="#10B981" style={{ margin: '0 auto 10px' }} />
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)' }}>No Rejected Records Found</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>All ingested records passed validation or filters matched 0 rows.</div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', background: 'var(--bg-subtle)' }}>
                  <th style={{ padding: 12 }}>Lead / Payload</th>
                  <th style={{ padding: 12 }}>Channel</th>
                  <th style={{ padding: 12 }}>Rejection Reason</th>
                  <th style={{ padding: 12 }}>Validation Errors</th>
                  <th style={{ padding: 12 }}>Status</th>
                  <th style={{ padding: 12 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 12 }}>
                      <div style={{ fontWeight: 700 }}>{r.raw_payload?.title || r.raw_payload?.name || '(Unnamed)'}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {r.raw_payload?.email || r.raw_payload?.phone || 'No email/phone'}
                      </div>
                    </td>
                    <td style={{ padding: 12 }}>{r.channel}</td>
                    <td style={{ padding: 12 }}>
                      <span style={{ padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700, background: 'rgba(245, 158, 11, 0.15)', color: '#D97706' }}>
                        {r.rejection_reason}
                      </span>
                    </td>
                    <td style={{ padding: 12, maxWidth: 320 }}>
                      {(r.validation_errors || []).map((err, i) => (
                        <div key={i} style={{ fontSize: 11, color: '#EF4444' }}>• {err}</div>
                      ))}
                    </td>
                    <td style={{ padding: 12 }}>
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          background: r.status === 'REINGESTED' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(99, 102, 241, 0.15)',
                          color: r.status === 'REINGESTED' ? '#047857' : '#4338CA',
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          onClick={() => openEditor(r)}
                          style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--primary)', color: 'white', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                        >
                          <Edit3 size={12} /> Fix & Reingest
                        </button>
                        {r.status !== 'REINGESTED' && r.status !== 'DISMISSED' && (
                          <button
                            onClick={() => handleDismiss(r.id)}
                            style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text-muted)', fontSize: 12, cursor: 'pointer' }}
                          >
                            Dismiss
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Correction & Audit Drawer Modal */}
      {selectedRecord && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto', padding: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h3 className="text-h3" style={{ margin: 0 }}>Correct & Re-Ingest Lead Record</h3>
              <button onClick={() => setSelectedRecord(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <XCircle size={20} />
              </button>
            </div>

            {selectedRecord.validation_errors?.length > 0 && (
              <div style={{ padding: 12, borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', marginBottom: 16 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#DC2626', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <AlertTriangle size={14} /> Active Validation Errors
                </div>
                {selectedRecord.validation_errors.map((e, i) => (
                  <div key={i} style={{ fontSize: 12, color: '#B91C1C' }}>• {e}</div>
                ))}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              {[
                ['title', 'Lead Title / Contact Name *'],
                ['company_name', 'Company Name'],
                ['email', 'Email Address'],
                ['phone', 'Phone Number'],
                ['deal_value', 'Deal Value'],
              ].map(([key, label]) => (
                <div key={key}>
                  <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>{label}</label>
                  <input
                    value={editFields[key] ?? ''}
                    onChange={(e) => setEditFields({ ...editFields, [key]: e.target.value })}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
                  />
                </div>
              ))}
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Notes</label>
              <textarea
                rows={2}
                value={editFields.notes ?? ''}
                onChange={(e) => setEditFields({ ...editFields, notes: e.target.value })}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
              />
            </div>

            {selectedRecord.rejection_reason === 'duplicate' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 16, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={overrideDuplicate}
                  onChange={(e) => setOverrideDuplicate(e.target.checked)}
                />
                Merge interaction with existing duplicate lead instead of blocking re-ingestion
              </label>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginBottom: 20 }}>
              <button
                onClick={handleSaveAndRevalidate}
                disabled={actionBusy}
                style={{ padding: '9px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
              >
                Save & Revalidate
              </button>
              <button
                onClick={handleReingest}
                disabled={actionBusy}
                className="btn-primary"
                style={{ padding: '9px 16px', borderRadius: 8, fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <UploadCloud size={15} /> Re-ingest into CRM
              </button>
            </div>

            {/* Audit Trail */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <History size={14} /> Audit Trail
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                {(selectedRecord.audit_trail || []).map((a, idx) => (
                  <div key={idx} style={{ fontSize: 11, padding: '6px 10px', borderRadius: 6, background: 'var(--bg-subtle)' }}>
                    <strong>{a.action}</strong> by {a.actor} ({new Date(a.timestamp).toLocaleString()}): {a.details}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
