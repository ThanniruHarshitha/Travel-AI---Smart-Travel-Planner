import React, { useContext } from 'react';
import { Globe } from 'lucide-react';
import { LanguageContext } from '../context/LanguageContext';

const LanguageSelector = () => {
  const { language, setLanguage } = useContext(LanguageContext);

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '0.2rem 0.45rem' }}>
      <Globe size={13} color="#0F766E" />
      <select
        aria-label="Interface Language"
        value={language}
        onChange={(e) => setLanguage(e.target.value)}
        style={{ border: 'none', background: 'transparent', fontSize: '0.78rem', fontWeight: 600, color: '#0F172A', cursor: 'pointer', outline: 'none' }}
      >
        <option value="en">EN</option>
        <option value="hi">हिं (HI)</option>
        <option value="te">తె (TE)</option>
      </select>
    </div>
  );
};

export default LanguageSelector;
