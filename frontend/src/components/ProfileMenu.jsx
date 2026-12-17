import React, { useContext, useState } from 'react';
import { User, Check, X, LogOut } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import { updateUserProfileAPI } from '../services/api';

const ProfileMenu = () => {
  const { user, token, updateUser, logout } = useContext(AuthContext);
  const { language, setLanguage, t } = useContext(LanguageContext);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [defaultCurrency, setDefaultCurrency] = useState(user?.defaultCurrency || 'INR');
  const [pace, setPace] = useState(user?.travelPreferences?.pace || 'balanced');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  if (!user) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await updateUserProfileAPI(
        {
          name: name.trim(),
          preferredLanguage: language,
          defaultCurrency,
          travelPreferences: { pace }
        },
        token
      );
      if (res?.user && updateUser) updateUser(res.user);
      setMsg('Profile preferences saved.');
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.32rem 0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', background: '#fff', color: '#0F172A', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
      >
        <User size={14} color="#0F766E" />
        <span>{user.name}</span>
      </button>

      {open && (
        <div style={{ position: 'absolute', right: 0, top: '110%', width: '280px', background: '#fff', border: '1px solid #CBD5E1', borderRadius: '14px', padding: '0.9rem', boxShadow: '0 10px 25px rgba(15,23,42,0.12)', zIndex: 50 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
            <strong style={{ fontSize: '0.88rem' }}>Profile &amp; Preferences</strong>
            <button type="button" onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}><X size={15} /></button>
          </div>
          <div style={{ fontSize: '0.76rem', color: '#64748B', marginBottom: '0.6rem' }}>{user.email}</div>

          <form onSubmit={handleSave} style={{ display: 'grid', gap: '0.5rem' }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display Name" required style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }} />
            <select value={language} onChange={(e) => setLanguage(e.target.value)} style={{ padding: '0.4rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
              <option value="en">English (EN)</option>
              <option value="hi">हिन्दी (HI)</option>
              <option value="te">తెలుగు (TE)</option>
            </select>
            <select value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)} style={{ padding: '0.4rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
              <option value="INR">Default: INR (₹)</option>
              <option value="USD">Default: USD ($)</option>
            </select>
            <select value={pace} onChange={(e) => setPace(e.target.value)} style={{ padding: '0.4rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem' }}>
              <option value="relaxed">Pace: Relaxed</option>
              <option value="balanced">Pace: Balanced</option>
              <option value="active">Pace: Active</option>
            </select>
            <button type="submit" disabled={saving} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.45rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
              <Check size={14} /> {saving ? 'Saving...' : 'Save Profile'}
            </button>
            {msg && <div style={{ fontSize: '0.74rem', color: '#0F766E', fontWeight: 600 }}>{msg}</div>}
          </form>

          {logout && (
            <div style={{ borderTop: '1px solid #F1F5F9', marginTop: '0.65rem', paddingTop: '0.6rem' }}>
              <button
                type="button"
                onClick={() => { setOpen(false); logout(); }}
                style={{ width: '100%', background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA', borderRadius: '8px', padding: '0.45rem', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
              >
                <LogOut size={14} /> {t('nav.logout', 'Logout')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ProfileMenu;
