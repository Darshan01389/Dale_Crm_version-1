import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Sliders, Plus, Trash2, Save, CheckCircle2, AlertCircle } from 'lucide-react';

const DOMAINS = ['Education', 'Real Estate', 'Automobile', 'Financial Services'];
const CORE_FIELD_OPTIONS = ['title', 'email', 'phone', 'company_name', 'deal_value', 'occupation', 'education'];

export default function DomainSchemaBuilder() {
  const [selectedDomain, setSelectedDomain] = useState('Education');
  const [templates, setTemplates] = useState({});
  const [savedConfigs, setSavedConfigs] = useState([]);
  const [customFields, setCustomFields] = useState([]);
  const [requiredFields, setRequiredFields] = useState(['title', 'email']);
  const [minDealValue, setMinDealValue] = useState('');
  const [maxDealValue, setMaxDealValue] = useState('');
  const [highMin, setHighMin] = useState(75);
  const [mediumMin, setMediumMin] = useState(45);
  const [defaultStage, setDefaultStage] = useState('New');
  const [slaHours, setSlaHours] = useState(12);
  const [isActive, setIsActive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const authHeaders = () => {
    const token = localStorage.getItem('voiceiq_token');
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  };

  const applyConfigToForm = useCallback((cfg) => {
    if (!cfg) return;
    setCustomFields(cfg.custom_fields || []);
    setRequiredFields(cfg.required_fields || ['title', 'email']);
    const dvRules = cfg.validation_rules?.deal_value || {};
    setMinDealValue(dvRules.min ?? '');
    setMaxDealValue(dvRules.max ?? '');
    setHighMin(cfg.priority_thresholds?.high_min ?? 75);
    setMediumMin(cfg.priority_thresholds?.medium_min ?? 45);
    setDefaultStage(cfg.domain_config?.default_stage || 'Qualified');
    setSlaHours(cfg.domain_config?.sla_hours ?? 12);
    setIsActive(cfg.is_active !== undefined ? cfg.is_active : true);
  }, []);

  const loadSchemas = useCallback(async () => {
    setLoading(true);
    try {
      const [tplRes, listRes] = await Promise.all([
        axios.get('/api/domain-schemas/templates', { headers: authHeaders() }),
        axios.get('/api/domain-schemas/', { headers: authHeaders() }),
      ]);
      const tplMap = tplRes.data?.templates || {};
      const configs = listRes.data?.configs || [];
      setTemplates(tplMap);
      setSavedConfigs(configs);

      const activeCfg = configs.find((c) => c.is_active) || configs[0];
      if (activeCfg) {
        setSelectedDomain(activeCfg.domain);
        applyConfigToForm(activeCfg);
      } else if (tplMap['Education']) {
        setSelectedDomain('Education');
        applyConfigToForm(tplMap['Education']);
      }
    } catch (err) {
      console.error('Could not load domain schemas:', err);
    } finally {
      setLoading(false);
    }
  }, [applyConfigToForm]);

  useEffect(() => {
    loadSchemas();
  }, [loadSchemas]);

  const handleDomainSwitch = (dom) => {
    setSelectedDomain(dom);
    setFeedback(null);
    const existing = savedConfigs.find((c) => c.domain === dom);
    if (existing) {
      applyConfigToForm(existing);
    } else if (templates[dom]) {
      applyConfigToForm({ ...templates[dom], is_active: true });
    }
  };

  const addCustomField = () => {
    setCustomFields((prev) => [
      ...prev,
      { name: `custom_${prev.length + 1}`, label: 'New Field', field_type: 'text', required: false, options: [] },
    ]);
  };

  const updateCustomField = (idx, key, val) => {
    setCustomFields((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: val } : f)));
  };

  const removeCustomField = (idx) => {
    setCustomFields((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleRequiredField = (fieldKey) => {
    setRequiredFields((prev) =>
      prev.includes(fieldKey) ? prev.filter((x) => x !== fieldKey) : [...prev, fieldKey]
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const validationRules = {};
      if (minDealValue !== '' || maxDealValue !== '') {
        validationRules.deal_value = {
          ...(minDealValue !== '' ? { min: Number(minDealValue) } : {}),
          ...(maxDealValue !== '' ? { max: Number(maxDealValue) } : {}),
        };
      }
      await axios.put(
        `/api/domain-schemas/${encodeURIComponent(selectedDomain)}`,
        {
          domain: selectedDomain,
          is_active: isActive,
          custom_fields: customFields.map((f) => ({
            ...f,
            options: typeof f.options === 'string'
              ? f.options.split(',').map((s) => s.trim()).filter(Boolean)
              : (f.options || []),
          })),
          required_fields: requiredFields,
          validation_rules: validationRules,
          priority_thresholds: {
            high_min: Number(highMin),
            medium_min: Number(mediumMin),
          },
          domain_config: {
            default_stage: defaultStage,
            sla_hours: Number(slaHours),
            auto_score_on_ingest: true,
          },
        },
        { headers: authHeaders() }
      );
      setFeedback({ type: 'success', text: `Saved tenant schema configuration for ${selectedDomain}.` });
      await loadSchemas();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.detail || 'Failed to save domain schema.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div style={{ padding: 20, fontSize: 13, color: 'var(--text-muted)' }}>Loading Domain Schema Builder...</div>;
  }

  return (
    <div className="card" style={{ padding: 28, borderRadius: 14, border: '1px solid var(--border)', background: 'var(--bg-surface)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h3 className="text-h3" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sliders size={18} color="var(--primary)" />
            Configurable Domain Schema Builder
          </h3>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Define tenant-level industry schema, custom lead fields, ingestion validation rules, and dynamic priority thresholds
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {DOMAINS.map((dom) => {
            const activeBadge = savedConfigs.find((c) => c.domain === dom && c.is_active);
            const selected = selectedDomain === dom;
            return (
              <button
                key={dom}
                type="button"
                onClick={() => handleDomainSwitch(dom)}
                style={{
                  padding: '7px 12px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid var(--border)',
                  background: selected ? 'var(--primary)' : 'var(--bg-subtle)',
                  color: selected ? 'white' : 'var(--text)',
                }}
              >
                {dom} {activeBadge ? '✓' : ''}
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {/* Required Fields */}
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
            REQUIRED CORE INGESTION FIELDS
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {CORE_FIELD_OPTIONS.map((f) => {
              const checked = requiredFields.includes(f);
              return (
                <label
                  key={f}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: checked ? 'var(--primary-glow)' : 'var(--bg)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleRequiredField(f)} />
                  {f}
                </label>
              );
            })}
          </div>
        </div>

        {/* Custom Lead Fields */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              CUSTOM INDUSTRY LEAD FIELDS ({selectedDomain.toUpperCase()})
            </div>
            <button
              type="button"
              onClick={addCustomField}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--primary)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Plus size={14} /> Add Field
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {customFields.map((field, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 120px 90px 1fr 34px',
                  gap: 8,
                  alignItems: 'center',
                  padding: 10,
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                <input
                  placeholder="field_key"
                  value={field.name}
                  onChange={(e) => updateCustomField(idx, 'name', e.target.value)}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
                <input
                  placeholder="Display Label"
                  value={field.label}
                  onChange={(e) => updateCustomField(idx, 'label', e.target.value)}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
                <select
                  value={field.field_type}
                  onChange={(e) => updateCustomField(idx, 'field_type', e.target.value)}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                >
                  <option value="text">Text</option>
                  <option value="number">Number</option>
                  <option value="email">Email</option>
                  <option value="phone">Phone</option>
                  <option value="select">Select</option>
                  <option value="date">Date</option>
                  <option value="boolean">Boolean</option>
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(field.required)}
                    onChange={(e) => updateCustomField(idx, 'required', e.target.checked)}
                  />
                  Req
                </label>
                <input
                  placeholder="Options (comma-sep)"
                  value={Array.isArray(field.options) ? field.options.join(', ') : (field.options || '')}
                  onChange={(e) => updateCustomField(idx, 'options', e.target.value)}
                  style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
                <button
                  type="button"
                  onClick={() => removeCustomField(idx)}
                  style={{ background: 'none', border: 'none', color: '#EF4444', cursor: 'pointer' }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Validation Rules & Priority Thresholds */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10 }}>
              DEAL VALUE VALIDATION RULES
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>Min Deal Value</label>
                <input
                  type="number"
                  value={minDealValue}
                  onChange={(e) => setMinDealValue(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>Max Deal Value</label>
                <input
                  type="number"
                  value={maxDealValue}
                  onChange={(e) => setMaxDealValue(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
              </div>
            </div>
          </div>

          <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10 }}>
              LEAD PRIORITY THRESHOLDS (0-100 SCALE)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>High Priority Min (≥)</label>
                <input
                  type="number"
                  value={highMin}
                  onChange={(e) => setHighMin(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-muted)' }}>Medium Priority Min (≥)</label>
                <input
                  type="number"
                  value={mediumMin}
                  onChange={(e) => setMediumMin(e.target.value)}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 12 }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Domain Specific Workflow Settings */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 12, alignItems: 'end' }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              DEFAULT ENTRY STAGE
            </label>
            <input
              value={defaultStage}
              onChange={(e) => setDefaultStage(e.target.value)}
              style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
            />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
              SLA FIRST-RESPONSE (HOURS)
            </label>
            <input
              type="number"
              value={slaHours}
              onChange={(e) => setSlaHours(e.target.value)}
              style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-surface)', color: 'var(--text)', fontSize: 13 }}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, paddingBottom: 8 }}>
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Set as Active Organization Domain
          </label>
        </div>

        {feedback && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: feedback.type === 'error' ? '#EF4444' : '#10B981', fontWeight: 600 }}>
            {feedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            {feedback.text}
          </div>
        )}

        <div>
          <button
            type="submit"
            disabled={saving}
            className="btn-primary"
            style={{ padding: '10px 20px', borderRadius: 10, fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Save size={15} />
            {saving ? 'Saving Schema...' : `Save ${selectedDomain} Configuration`}
          </button>
        </div>
      </form>
    </div>
  );
}
