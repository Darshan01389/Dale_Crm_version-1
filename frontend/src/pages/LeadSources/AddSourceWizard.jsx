import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useToast } from '../../contexts/ToastContext';

const SOURCE_TYPES = [
  { id: 'google_forms', name: 'Google Forms', icon: '📝', desc: 'Capture Google Forms submissions via OAuth/webhook secret.' },
  { id: 'external_db', name: 'External Database URL', icon: '🗄️', desc: 'Sync tabular leads safely from external Postgres/MySQL DB.' },
  { id: 'website_form', name: 'Website Forms', icon: '🧾', desc: 'Capture HTML/React landing page form submissions.' },
  { id: 'website', name: 'Website Tracker', icon: '🌐', desc: 'Track pageviews and form submissions via JS snippet.' },
  { id: 'social_ads', name: 'Social Ads', icon: '📣', desc: 'Sync leads directly from Meta, Instagram & LinkedIn Lead Ads.' },
  { id: 'csv_excel', name: 'CSV / Excel Upload', icon: '📊', desc: 'Import .csv or .xlsx spreadsheets with automatic validation.' },
  { id: 'external_api', name: 'External APIs', icon: '🔌', desc: 'Ingest leads from third-party REST APIs with encrypted keys.' },
  { id: 'webhook', name: 'Custom Webhook', icon: '🔗', desc: 'Receive JSON payloads from Zapier, Make, or custom apps.' },
  { id: 'manual', name: 'Manual Lead Entry', icon: '✍️', desc: 'Enter & validate individual leads directly into CRM.' },
];

const AddSourceWizard = () => {
  const [step, setStep] = useState(1);
  const [selectedType, setSelectedType] = useState(null);
  const [sourceName, setSourceName] = useState('');
  const [loading, setLoading] = useState(false);
  const [createdSource, setCreatedSource] = useState(null);

  // Connector-specific configuration (credentials stored encrypted on backend)
  const [formId, setFormId] = useState('');
  const [oauthClientId, setOauthClientId] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [databaseUrl, setDatabaseUrl] = useState('');
  const [dbTable, setDbTable] = useState('leads');
  const [apiEndpoint, setApiEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [socialPlatform, setSocialPlatform] = useState('Meta Lead Ads');

  // File / Manual immediate ingestion states
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadReport, setUploadReport] = useState(null);
  const [manualLead, setManualLead] = useState({
    title: '',
    email: '',
    phone: '',
    company_name: '',
    deal_value: '',
    notes: '',
  });
  const [manualOutcome, setManualOutcome] = useState(null);

  const navigate = useNavigate();
  const { show: showToast } = useToast();

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setManualOutcome(null);
    try {
      const token = localStorage.getItem('voiceiq_token');
      const res = await axios.post(
        '/api/intelligence/ingest/raw',
        {
          channel: 'manual',
          source_platform: sourceName || 'Manual Lead Entry',
          record: {
            ...manualLead,
            deal_value: manualLead.deal_value ? Number(manualLead.deal_value) : undefined,
          },
          quarantine_duplicates: true,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setManualOutcome(res.data);
      if (res.data.accepted) {
        showToast({ type: 'success', message: 'Manual lead validated and ingested!' });
      } else {
        showToast({ type: 'error', message: 'Record flagged & queued in Data Quality / Rejected Leads.' });
      }
    } catch (err) {
      showToast({ type: 'error', message: err.response?.data?.detail || 'Manual ingestion failed.' });
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async () => {
    if (!selectedFile) return showToast({ type: 'error', message: 'Select a .csv or .xlsx file first.' });
    setLoading(true);
    setUploadReport(null);
    try {
      const token = localStorage.getItem('voiceiq_token');
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('channel', 'csv_excel');
      fd.append('source_platform', sourceName || selectedFile.name);
      fd.append('quarantine_duplicates', 'true');
      const res = await axios.post('/api/lead-sources/ingest/file', fd, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'multipart/form-data',
        },
      });
      setUploadReport(res.data);
      showToast({
        type: 'success',
        message: `Processed ${res.data.total_rows} rows: ${res.data.ingested} ingested, ${res.data.quarantined} queued for review.`,
      });
    } catch (err) {
      showToast({ type: 'error', message: err.response?.data?.detail || 'File upload failed.' });
    } finally {
      setLoading(false);
    }
  };

  const handleNext = async () => {
    if (step === 1) {
      if (!selectedType) return showToast({ type: 'error', message: 'Please select a source type.' });
      setStep(2);
      return;
    }

    if (step === 2) {
      if (selectedType.id === 'manual' || selectedType.id === 'csv_excel') {
        setStep(3);
        return;
      }
      if (!sourceName.trim()) return showToast({ type: 'error', message: 'Please enter a source name.' });

      const authConfig = {};
      if (selectedType.id === 'google_forms') {
        if (formId) authConfig.form_id = formId;
        if (oauthClientId) authConfig.client_id = oauthClientId;
        if (webhookSecret) authConfig.webhook_secret = webhookSecret;
      } else if (selectedType.id === 'external_db') {
        if (!databaseUrl.trim()) {
          return showToast({ type: 'error', message: 'Enter a database connection URL (stored encrypted on server).' });
        }
        authConfig.database_url = databaseUrl.trim();
        authConfig.table_name = dbTable.trim() || 'leads';
      } else if (selectedType.id === 'external_api') {
        if (apiEndpoint) authConfig.endpoint_url = apiEndpoint.trim();
        if (apiKey) authConfig.api_key = apiKey.trim();
      } else if (selectedType.id === 'social_ads') {
        authConfig.provider = socialPlatform;
      }

      setLoading(true);
      try {
        const token = localStorage.getItem('voiceiq_token');
        const res = await axios.post(
          '/api/lead-sources/',
          {
            name: sourceName,
            platform_type: selectedType.name,
            status: 'Active',
            sync_schedule: 'Real-time',
            auth_config: Object.keys(authConfig).length > 0 ? authConfig : null,
            field_mapping: { name: 'title', email: 'email', phone: 'phone', company: 'company_name' },
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        setCreatedSource(res.data);
        setDatabaseUrl('');
        setApiKey('');
        setWebhookSecret('');
        setStep(3);
        showToast({ type: 'success', message: 'Lead Source created & encrypted securely!' });
      } catch (err) {
        console.error(err);
        showToast({ type: 'error', message: err.response?.data?.detail || 'Failed to create lead source.' });
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="card" style={{ maxWidth: 880, margin: '0 auto', padding: 32 }}>
      <div style={{ display: 'flex', gap: 12, marginBottom: 32, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button
            onClick={() => (step > 1 ? setStep(step - 1) : navigate('/sources/connected'))}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
          >
            ← Back
          </button>
          <h2 className="text-h2" style={{ margin: 0 }}>Add New Lead Source</h2>
        </div>
        <button
          onClick={() => navigate('/data-quality')}
          style={{
            padding: '6px 12px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: 'var(--bg-surface)',
            color: 'var(--text-muted)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          View Rejected Leads Queue →
        </button>
      </div>

      {/* Step Indicators */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 36 }}>
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              background: step >= s ? 'var(--primary)' : 'var(--border)',
            }}
          />
        ))}
      </div>

      {/* Step 1: Select Type */}
      {step === 1 && (
        <div>
          <h3 className="text-h3" style={{ marginBottom: 20 }}>Select Ingestion Channel</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
            {SOURCE_TYPES.map((type) => (
              <div
                key={type.id}
                onClick={() => setSelectedType(type)}
                style={{
                  padding: 20,
                  borderRadius: 12,
                  border: `2px solid ${selectedType?.id === type.id ? 'var(--primary)' : 'var(--border)'}`,
                  cursor: 'pointer',
                  background: selectedType?.id === type.id ? 'var(--primary-glow)' : 'var(--bg-surface)',
                  transition: 'all 0.2s ease',
                }}
              >
                <div style={{ fontSize: 22, marginBottom: 10 }}>{type.icon}</div>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text)', marginBottom: 4 }}>{type.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>{type.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 2: Configuration */}
      {step === 2 && selectedType && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h3 className="text-h3" style={{ marginBottom: 4 }}>Configure {selectedType.name}</h3>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
              Source Label / Campaign Name
            </label>
            <input
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder={`e.g. ${selectedType.name} Production`}
              style={{ width: '100%', padding: '11px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
            />
          </div>

          {selectedType.id === 'google_forms' && (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Google Form ID
                </label>
                <input
                  type="text"
                  value={formId}
                  onChange={(e) => setFormId(e.target.value)}
                  placeholder="1FAIpQLSc..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  OAuth Client ID (public) & Verification Secret (encrypted server-side)
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <input
                    type="text"
                    value={oauthClientId}
                    onChange={(e) => setOauthClientId(e.target.value)}
                    placeholder="Google OAuth Client ID"
                    style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                  />
                  <input
                    type="password"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder="Apps Script Shared Secret"
                    style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                  />
                </div>
              </div>
            </>
          )}

          {selectedType.id === 'external_db' && (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  External Database Connection URL (Encrypted with Fernet AES before storage)
                </label>
                <input
                  type="password"
                  value={databaseUrl}
                  onChange={(e) => setDatabaseUrl(e.target.value)}
                  placeholder="postgresql://readonly_user:***@host:5432/marketing_db"
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Source Table Name
                </label>
                <input
                  type="text"
                  value={dbTable}
                  onChange={(e) => setDbTable(e.target.value)}
                  placeholder="inbound_leads"
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
              </div>
            </>
          )}

          {selectedType.id === 'external_api' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  External API Base URL
                </label>
                <input
                  type="url"
                  value={apiEndpoint}
                  onChange={(e) => setApiEndpoint(e.target.value)}
                  placeholder="https://api.partner.com/v1/leads"
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                  API Key / Bearer Token (Encrypted)
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk_live_..."
                  style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
              </div>
            </div>
          )}

          {selectedType.id === 'social_ads' && (
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
                Social Platform
              </label>
              <select
                value={socialPlatform}
                onChange={(e) => setSocialPlatform(e.target.value)}
                style={{ width: '100%', padding: '10px 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
              >
                <option value="Meta Lead Ads">Meta / Facebook Lead Ads</option>
                <option value="Instagram Lead Forms">Instagram Lead Forms</option>
                <option value="LinkedIn Lead Gen Forms">LinkedIn Lead Gen Forms</option>
              </select>
            </div>
          )}

          {(selectedType.id === 'csv_excel' || selectedType.id === 'manual') && (
            <p className="text-muted" style={{ fontSize: 13 }}>
              Proceed to Step 3 to upload your file or submit a validated lead directly. Invalid or duplicate entries will automatically be placed in Data Quality & Rejected Leads for correction.
            </p>
          )}
        </div>
      )}

      {/* Step 3: Interactive Connector / Upload / Snippet */}
      {step === 3 && selectedType && (
        <div>
          {selectedType.id === 'csv_excel' && (
            <div style={{ padding: 24, background: 'var(--bg-subtle)', borderRadius: 12, border: '1px solid var(--border)' }}>
              <h4 style={{ margin: '0 0 8px' }}>Upload CSV or Excel (.xlsx) Lead Sheet</h4>
              <p className="text-muted" style={{ fontSize: 13, marginBottom: 16 }}>
                Expected columns: <code>title</code> (or <code>name</code>), <code>email</code>, <code>phone</code>, <code>company_name</code>, <code>deal_value</code>, <code>notes</code>. Bad rows are persisted in Rejected Leads for correction.
              </p>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={handleFileUpload}
                  disabled={loading}
                  className="btn-primary"
                  style={{ padding: '10px 18px', borderRadius: 8, fontWeight: 700 }}
                >
                  {loading ? 'Ingesting...' : 'Upload & Validate Leads'}
                </button>
              </div>
              {uploadReport && (
                <div style={{ marginTop: 16, padding: 14, borderRadius: 8, background: 'var(--bg-surface)', border: '1px solid var(--border)', fontSize: 13 }}>
                  <strong>Import Summary:</strong> Total {uploadReport.total_rows} ·{' '}
                  <span style={{ color: '#10B981', fontWeight: 700 }}>Ingested {uploadReport.ingested}</span> ·{' '}
                  <span style={{ color: '#F59E0B', fontWeight: 700 }}>Quarantined {uploadReport.quarantined}</span>
                </div>
              )}
            </div>
          )}

          {selectedType.id === 'manual' && (
            <form onSubmit={handleManualSubmit} style={{ padding: 24, background: 'var(--bg-subtle)', borderRadius: 12, border: '1px solid var(--border)', display: 'grid', gap: 12 }}>
              <h4 style={{ margin: 0 }}>Validated Manual Lead Entry</h4>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <input
                  placeholder="Contact / Lead Name *"
                  value={manualLead.title}
                  onChange={(e) => setManualLead({ ...manualLead, title: e.target.value })}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
                <input
                  placeholder="Company Name"
                  value={manualLead.company_name}
                  onChange={(e) => setManualLead({ ...manualLead, company_name: e.target.value })}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
                <input
                  placeholder="Email Address"
                  value={manualLead.email}
                  onChange={(e) => setManualLead({ ...manualLead, email: e.target.value })}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
                <input
                  placeholder="Phone Number"
                  value={manualLead.phone}
                  onChange={(e) => setManualLead({ ...manualLead, phone: e.target.value })}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
                <input
                  type="number"
                  placeholder="Estimated Deal Value"
                  value={manualLead.deal_value}
                  onChange={(e) => setManualLead({ ...manualLead, deal_value: e.target.value })}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
                <input
                  placeholder="Notes / Requirements"
                  value={manualLead.notes}
                  onChange={(e) => setManualLead({ ...manualLead, notes: e.target.value })}
                  style={{ padding: 10, borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)' }}
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary" style={{ padding: '10px 18px', borderRadius: 8, fontWeight: 700, width: 'fit-content' }}>
                {loading ? 'Submitting...' : 'Validate & Submit Lead'}
              </button>
              {manualOutcome && (
                <div style={{ fontSize: 13, color: manualOutcome.accepted ? '#10B981' : '#F59E0B' }}>
                  {manualOutcome.accepted
                    ? `Ingested cleanly (Lead ID: ${manualOutcome.lead_id})`
                    : `Quarantined (${manualOutcome.rejection_reason}): ${(manualOutcome.validation_errors || []).join('; ')}`}
                </div>
              )}
            </form>
          )}

          {createdSource && (
            <>
              <h3 className="text-h3" style={{ marginBottom: 16, color: 'var(--success)' }}>Source Connected Successfully</h3>
              <div style={{ padding: 24, background: 'var(--bg-subtle)', borderRadius: 12, border: '1px solid var(--border)', marginBottom: 24 }}>
                {(selectedType.id === 'webhook' || selectedType.id === 'website_form' || selectedType.id === 'social_ads') && (
                  <>
                    <h4 style={{ margin: '0 0 8px' }}>Ingestion Endpoint URL</h4>
                    <code style={{ display: 'block', padding: 14, background: '#1E293B', color: '#10B981', borderRadius: 8, fontSize: 13, wordBreak: 'break-all' }}>
                      {`${window.location.origin}/api/webhooks/${createdSource.id}`}
                    </code>
                  </>
                )}

                {selectedType.id === 'website' && (
                  <>
                    <h4 style={{ margin: '0 0 8px' }}>Tracking Snippet</h4>
                    <pre style={{ margin: 0, padding: 14, background: '#1E293B', color: '#60A5FA', borderRadius: 8, fontSize: 13, overflowX: 'auto' }}>
{`<script src="${window.location.origin}/crm-tracker.js"></script>
<script>
  CRM.init({ sourceId: "${createdSource.id}" });
</script>`}
                    </pre>
                  </>
                )}

                {selectedType.id === 'google_forms' && (
                  <>
                    <h4 style={{ margin: '0 0 8px' }}>Google Forms Ingestion Endpoint</h4>
                    <code style={{ display: 'block', padding: 14, background: '#1E293B', color: '#10B981', borderRadius: 8, fontSize: 13, wordBreak: 'break-all' }}>
                      {`${window.location.origin}/api/lead-sources/${createdSource.id}/google-forms/ingest`}
                    </code>
                  </>
                )}

                {(selectedType.id === 'external_db' || selectedType.id === 'external_api') && (
                  <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>
                    Credentials were encrypted on the server before storage and masked from browser views. Trigger sync anytime via{' '}
                    <code>
                      /api/lead-sources/{createdSource.id}/{selectedType.id === 'external_db' ? 'external-db/sync' : 'external-api/ingest'}
                    </code>.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Footer Actions */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 32, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
        {step < 3 ? (
          <button
            className="btn-primary"
            onClick={handleNext}
            disabled={loading}
            style={{ padding: '12px 24px', borderRadius: 8, fontWeight: 700, minWidth: 120 }}
          >
            {loading ? 'Processing...' : 'Next Step →'}
          </button>
        ) : (
          <button
            className="btn-primary"
            onClick={() => navigate('/sources/connected')}
            style={{ padding: '12px 24px', borderRadius: 8, fontWeight: 700 }}
          >
            Finish & Return
          </button>
        )}
      </div>
    </div>
  );
};

export default AddSourceWizard;
