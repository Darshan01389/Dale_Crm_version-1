import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useUser } from '../contexts/UserContext';
import { useToast } from '../contexts/ToastContext';
import AddContactModal from '../components/AddContactModal';

const intentBadge = {
  high: { label: 'High Intent', cls: 'badge-high-intent' },
  risk: { label: 'At Risk', cls: 'badge-at-risk' },
  standard: { label: 'Standard', cls: 'badge-standard' },
};

const stageColors = {
  'New': '#D1D5DB', 'Contacted': '#93C5FD', 'Proposal': '#60A5FA',
  'Negotiation': '#2563EB', 'Closed-Won': '#4F46E5', 'Closed-Lost': '#9CA3AF',
};

const Leads = () => {
  const navigate = useNavigate();
  const { profile } = useUser();
  const { show } = useToast();
  const [leads, setLeads] = useState([]);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('All');
  const [intentFilter, setIntentFilter] = useState('All');
  const [selected, setSelected] = useState(null);
  const [showModal, setShowModal] = useState(false);

  // Map API lead fields → UI fields
  const normalizeLeads = (raw) => raw.map(l => {
    // status → stage label
    const statusMap = {
      new: 'New', contacted: 'Contacted', proposal: 'Proposal',
      negotiation: 'Negotiation', won: 'Closed-Won', lost: 'Closed-Lost',
      qualified: 'Proposal', cold: 'Contacted'
    };
    // ai_score → intent
    let intent = 'standard';
    if (l.ai_score != null) {
      if (l.ai_score >= 70) intent = 'high';
      else if (l.ai_score <= 35) intent = 'risk';
    } else if (l.sentiment_label === 'positive') intent = 'high';
    else if (l.sentiment_label === 'negative') intent = 'risk';

    // last_contacted_at → relative time string
    let lastContact = 'Never';
    if (l.last_contacted_at) {
      const diff = Date.now() - new Date(l.last_contacted_at).getTime();
      const hrs = Math.floor(diff / 3600000);
      if (hrs < 24) lastContact = `${hrs}h ago`;
      else lastContact = `${Math.floor(hrs / 24)}d ago`;
    }

    // deal_value → formatted ₹ string
    const val = l.deal_value ?? 0;
    const valStr = val >= 100000
      ? `₹${(val / 100000).toFixed(1)}L`
      : `₹${(val / 1000).toFixed(0)}K`;

    return {
      id: l.id,
      name: l.title || l.name || 'Unknown',
      company: l.company || '—',
      phone: l.phone || '—',
      stage: statusMap[l.status] || l.status || 'New',
      intent,
      value: valStr,
      source: l.source || '—',
      lastContact,
      email: l.email,
      ai_summary: l.ai_score_summary,
    };
  });

  const loadLeads = async () => {
    try {
      const token = localStorage.getItem('voiceiq_token');
      const res = await fetch('/api/leads', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const d = await res.json();
        setLeads(normalizeLeads(d));
      } else {
        setLeads([]);
      }
    } catch {
      setLeads([]);
    }
  };

  useEffect(() => {
    loadLeads();
  }, []);

  const filtered = leads.filter(l => {
    const q = search.toLowerCase();
    if (q && !l.name?.toLowerCase().includes(q) && !l.company?.toLowerCase().includes(q)) return false;
    if (stageFilter !== 'All' && l.stage !== stageFilter) return false;
    if (intentFilter !== 'All' && l.intent !== intentFilter) return false;
    return true;
  });

  const handleExportCSV = async () => {
    try {
      const token = localStorage.getItem('voiceiq_token');
      const response = await fetch('/api/leads/export/csv', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `leads_export_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        show({ type: 'success', message: 'Leads CSV downloaded successfully!' });
        return;
      }
      // Client-side fallback if backend export route is not available
      const headers = ["ID", "Title", "Company", "Email", "Phone", "Status", "AI Score", "Sentiment"];
      const rows = leads.map(l => [
        l.id,
        `"${(l.title || '').replace(/"/g, '""')}"`,
        `"${(l.company || '').replace(/"/g, '""')}"`,
        `"${l.email || ''}"`,
        `"${l.phone || ''}"`,
        `"${l.status || ''}"`,
        l.ai_score || 0,
        `"${l.sentiment || ''}"`
      ]);
      const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `leads_export_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      show({ type: 'success', message: 'Leads CSV exported successfully!' });
    } catch (err) {
      console.error(err);
      show({ type: 'error', message: 'Failed to download leads CSV.' });
    }
  };

  const stages = ['All', 'New', 'Contacted', 'Proposal', 'Negotiation', 'Closed-Won'];

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--bg)', overflow: 'hidden' }} className="animate-in">
      <div style={{ padding: '32px 32px 0' }}>
        <h1 className="text-h1" style={{ margin: 0 }}>Leads Pipeline</h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 8, fontWeight: 500 }}>Manage your active prospects and deal progression</p>
      </div>

      {/* Toolbar */}
      <div className="glass" style={{ 
        padding: '24px 32px', borderBottom: '1px solid var(--border)', 
        background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', 
        gap: 20, flexShrink: 0, flexWrap: 'wrap', zIndex: 20,
        marginTop: 20
      }}>
        <div style={{ position: 'relative', width: 300 }}>
          <svg style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
            width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
          </svg>
          <input
            placeholder="Search leads, companies..."
            className="input"
            value={search} onChange={e => setSearch(e.target.value)}
            style={{ paddingLeft: 44, height: 44 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, background: 'var(--bg-subtle)', padding: 6, borderRadius: 14, border: '1px solid var(--border-subtle)' }}>
          {stages.slice(0, 4).map(s => (
            <button key={s} onClick={() => setStageFilter(s)} style={{
              padding: '8px 18px', borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: 'none',
              background: stageFilter === s ? 'var(--primary)' : 'transparent',
              color: stageFilter === s ? 'white' : 'var(--text-muted)',
              transition: 'all 0.2s ease'
            }}>{s}</button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {[{ k: 'All', l: 'All Intent' }, { k: 'high', l: '🔥 High' }, { k: 'risk', l: '⚠️ Risk' }].map(({ k, l }) => (
            <button key={k} onClick={() => setIntentFilter(k)} style={{
              padding: '8px 18px', borderRadius: 12, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: '1px solid var(--border-subtle)',
              background: intentFilter === k ? 'var(--primary)' : 'var(--bg-surface)',
              color: intentFilter === k ? 'white' : 'var(--text-muted)',
              transition: 'all 0.2s ease',
              boxShadow: intentFilter === k ? '0 4px 12px var(--primary-glow)' : 'var(--shadow-sm)'
            }}>{l}</button>
          ))}
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 600, marginRight: 12 }}>{filtered.length} leads found</span>
          
          <button 
            onClick={handleExportCSV}
            className="btn-secondary"
            title="Download CSV report of leads"
            style={{ height: 44, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 8, borderRadius: 10, fontSize: 13, fontWeight: 700 }}
          >
            📥 Export CSV
          </button>

          {['Owner / Admin', 'Sales Admin', 'Team Lead', 'Manager', 'admin', 'admin/developers', 'Developer'].includes(profile?.role) && (
            <button 
              onClick={async () => {
                try {
                  const token = localStorage.getItem('voiceiq_token');
                  const leadIds = filtered.map(l => l.id);
                  await axios.post('/api/leads/distribute-ai', { lead_ids: leadIds }, {
                    headers: { Authorization: `Bearer ${token}` }
                  });
                  show({ type: 'success', message: 'Leads distributed via AI matching!' });
                } catch (err) {
                  show({ type: 'error', message: 'Error distributing leads. Ensure you have teams and reps assigned.' });
                }
              }} 
              className="btn-secondary" 
              style={{ height: 44, padding: '0 20px', border: '1px solid var(--primary)', color: 'var(--primary)' }}
            >
              🪄 AI Distribute
            </button>
          )}

          <button onClick={() => { setSelected(null); setShowModal(true); }} className="btn-primary" style={{ height: 44, padding: '0 24px' }}>
            <span style={{ marginRight: 8 }}>+</span> Add Lead
          </button>
        </div>
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 32px 32px' }} className="custom-scroll">
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 12px' }}>
          <thead style={{ position: 'sticky', top: 0, background: 'var(--bg)', zIndex: 10 }}>
            <tr>
              {['Prospect', 'Company', 'Status', 'AI Signal', 'Value', 'Last Activity', ''].map(h => (
                <th key={h} style={{ padding: '20px 24px', textAlign: 'left', fontSize: 11, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(lead => (
              <tr key={lead.id}
                style={{ 
                  background: 'var(--bg-surface)', 
                  cursor: 'pointer', 
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  boxShadow: 'var(--shadow-sm)'
                }}
                className="hover-lift"
              >
                <td style={{ padding: '20px 24px', borderRadius: '16px 0 0 16px', border: '1px solid var(--border-subtle)', borderRight: 'none' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ 
                      width: 44, height: 44, borderRadius: 14, background: 'var(--primary)', 
                      display: 'flex', alignItems: 'center', justifyContent: 'center', 
                      fontSize: 14, fontWeight: 800, color: 'white', flexShrink: 0,
                      boxShadow: '0 4px 10px var(--primary-glow)'
                    }}>
                      {lead.name?.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: 15 }}>{lead.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>Lead ID: #{lead.id}</div>
                    </div>
                  </div>
                </td>
                <td style={{ padding: '20px 24px', color: 'var(--text)', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)', fontWeight: 600 }}>{lead.company}</td>
                <td style={{ padding: '20px 24px', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <span style={{ 
                    fontSize: 11, fontWeight: 800, color: stageColors[lead.stage] || 'var(--text-muted)', 
                    background: (stageColors[lead.stage] || '#6B7280') + '15', 
                    padding: '6px 12px', borderRadius: 8, letterSpacing: '0.02em'
                  }}>
                    {lead.stage.toUpperCase()}
                  </span>
                </td>
                <td style={{ padding: '20px 24px', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
                  {lead.ai_summary === 'AI analysis in progress...' ? (
                    <span style={{ 
                      padding: '6px 12px', borderRadius: 8, 
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                      fontSize: 11, fontWeight: 800, letterSpacing: '0.02em',
                      display: 'flex', alignItems: 'center', gap: 6
                    }}>
                      <div className="shimmer-fast" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--primary)' }} />
                      ANALYZING...
                    </span>
                  ) : (
                    <span style={{ 
                      padding: '6px 12px', borderRadius: 8, 
                      background: lead.intent === 'high' ? 'rgba(99, 102, 241, 0.1)' : lead.intent === 'risk' ? 'rgba(217, 119, 6, 0.1)' : 'var(--bg-subtle)',
                      color: lead.intent === 'high' ? 'var(--success)' : lead.intent === 'risk' ? 'var(--owner-accent)' : 'var(--text-muted)',
                      fontSize: 11, fontWeight: 800, letterSpacing: '0.02em'
                    }}>
                      {intentBadge[lead.intent]?.label.toUpperCase() || lead.intent.toUpperCase()}
                    </span>
                  )}
                </td>
                <td style={{ padding: '20px 24px', fontWeight: 800, color: 'var(--text)', fontSize: 16, borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>{lead.value}</td>
                <td style={{ padding: '20px 24px', color: 'var(--text-muted)', fontSize: 13, fontWeight: 600, borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>{lead.lastContact}</td>
                <td style={{ padding: '20px 24px', borderRadius: '0 16px 16px 0', border: '1px solid var(--border-subtle)', borderLeft: 'none', textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    {profile?.role === 'Sales Rep' && (
                      <button 
                        onClick={async (e) => { 
                          e.stopPropagation();
                          if (!window.confirm(`Request manager intervention for ${lead.name}?`)) return;
                          try {
                            const token = localStorage.getItem('voiceiq_token');
                            const res = await fetch(`/api/leads/${lead.id}/request-manager`, {
                              method: 'POST',
                              headers: { Authorization: `Bearer ${token}` }
                            });
                            if (res.ok) {
                              show({ type: 'success', message: 'Manager has been notified! This lead is now on their Today Tasks.' });
                            }
                          } catch (err) {
                            show({ type: 'error', message: 'Failed to notify manager.' });
                          }
                        }}
                        className="btn-secondary" 
                        style={{ height: 36, padding: '0 12px', fontSize: 11, fontWeight: 800, background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}
                      >
                        Manager
                      </button>
                    )}
                    <button 
                      onClick={(e) => { e.stopPropagation(); navigate(`/leads/${lead.id}`); }}
                      className="btn-secondary" 
                      style={{ height: 36, padding: '0 16px', fontSize: 12, fontWeight: 700 }}
                    >
                      Open Profile
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div style={{ padding: 100, textAlign: 'center' }}>
            <div style={{ fontSize: 64, marginBottom: 24, filter: 'grayscale(1)' }}>🔍</div>
            <h3 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', margin: '0 0 12px' }}>No matches found</h3>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontWeight: 500, fontSize: 16 }}>Try adjusting your filters or search terms.</p>
          </div>
        )}
      </div>


      {/* Lead detail modal (Add/Edit) */}
      <AddContactModal 
        isOpen={showModal} 
        onClose={() => setShowModal(false)} 
        onSuccess={loadLeads}
      />

      {/* Mobile FAB */}
      <button 
        className="mobile-only"
        onClick={() => { setSelected(null); setShowModal(true); }}
        style={{
          position: 'fixed', bottom: 80, right: 20, width: 56, height: 56,
          borderRadius: '50%', background: 'var(--primary)', color: 'white',
          border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24,
          zIndex: 1000, cursor: 'pointer'
        }}
      >
        +
      </button>
    </div>
  );
};

export default Leads;
