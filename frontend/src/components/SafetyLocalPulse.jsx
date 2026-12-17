import React, { useState } from 'react';
import { ShieldAlert, PhoneCall, Hospital, ExternalLink, MapPin, CheckCircle2, BellRing } from 'lucide-react';
import { getEmergencyContactsForCountry } from '../utils/emergencyContacts';
import { buildContextualSafetyGuidance, buildNearbyHospitalLinks } from '../utils/travelSafety';
import { acknowledgeSafetyAlertAPI } from '../services/api';

const SafetyLocalPulse = ({
  destination = '',
  country = 'India',
  weather = null,
  itinerary = [],
  groupTrip = null,
  socket = null,
  token = null,
  onGroupUpdated = null
}) => {
  const [userCoords, setUserCoords] = useState(null);
  const [geoStatus, setGeoStatus] = useState(null);
  const [placeInput, setPlaceInput] = useState(destination || '');
  const [noteInput, setNoteInput] = useState('');
  const [alertFeedback, setAlertFeedback] = useState(null);

  const emergency = getEmergencyContactsForCountry(country);
  const guidance = buildContextualSafetyGuidance({ weather, itinerary });
  const hospitalLinks = buildNearbyHospitalLinks({ destination, userCoords });

  const requestLocationOptIn = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Browser geolocation is unavailable; using destination search instead.');
      return;
    }
    setGeoStatus('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: Number(pos.coords.latitude.toFixed(5)), lng: Number(pos.coords.longitude.toFixed(5)) });
        setGeoStatus('Location attached for this session (never collected continuously).');
      },
      () => {
        setGeoStatus('Location permission denied or unavailable; continuing without GPS coordinates.');
      },
      { timeout: 8000 }
    );
  };

  const sendGroupAlert = (type) => {
    if (!socket || !groupTrip?._id) return;
    setAlertFeedback(null);
    socket.emit(
      'group-trip:safety-alert',
      {
        groupTripId: groupTrip._id,
        type,
        place: (placeInput || destination || 'Current location').trim(),
        note: noteInput.trim(),
        ...(userCoords ? { latitude: userCoords.lat, longitude: userCoords.lng } : {})
      },
      (ack) => {
        if (ack?.success) {
          setAlertFeedback(`${type === 'sos' ? 'Group SOS alert' : 'Safety check-in'} sent to connected group members.`);
          setNoteInput('');
        } else {
          setAlertFeedback(ack?.message || 'Unable to send safety update.');
        }
      }
    );
  };

  const handleAck = async (alertId) => {
    if (!groupTrip?._id || !token) return;
    try {
      const res = await acknowledgeSafetyAlertAPI(groupTrip._id, alertId, token);
      if (res?.data && onGroupUpdated) onGroupUpdated(res.data);
    } catch {
      // Non-blocking
    }
  };

  return (
    <div
      id="safety-local-pulse"
      style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '1.25rem',
        marginTop: '1.25rem',
        marginBottom: '1.25rem'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.9rem' }}>
        <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#FEF2F2', color: '#DC2626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ShieldAlert size={19} />
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0F172A' }}>Safety &amp; Local Pulse</h3>
          <div style={{ fontSize: '0.8rem', color: '#475569' }}>
            Emergency contacts, medical facility links, and weather/activity precautions for {destination || country}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.9rem' }}>
        {/* Emergency Contacts */}
        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.9rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <PhoneCall size={15} color="#DC2626" /> Emergency Contacts ({emergency.country})
          </div>
          {emergency.supported ? (
            <div style={{ display: 'grid', gap: '0.3rem', fontSize: '0.82rem' }}>
              {emergency.contacts.map((c) => (
                <div key={c.label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#334155' }}>{c.label}</span>
                  <strong style={{ color: '#0F172A' }}>{c.number}</strong>
                </div>
              ))}
              <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '0.3rem' }}>Source: {emergency.source}</div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#475569' }}>{emergency.fallbackMessage}</p>
          )}
          <div style={{ fontSize: '0.72rem', color: '#991B1B', marginTop: '0.4rem', fontWeight: 600 }}>
            {emergency.disclaimer}
          </div>
        </div>

        {/* Nearby Hospitals & Contextual Guidance */}
        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.9rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Hospital size={15} color="#0F766E" /> Medical Assistance &amp; Precautions
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.55rem' }}>
            <a href={hospitalLinks.googleMapsUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#0F766E', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '0.28rem 0.6rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              Nearby Hospitals (Maps) <ExternalLink size={12} />
            </a>
            <button type="button" onClick={requestLocationOptIn} style={{ fontSize: '0.76rem', fontWeight: 600, color: '#334155', background: '#fff', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '0.28rem 0.6rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <MapPin size={12} /> {userCoords ? 'GPS Attached' : 'Use My GPS (Opt-in)'}
            </button>
          </div>
          {geoStatus && <div style={{ fontSize: '0.73rem', color: '#475569', marginBottom: '0.45rem' }}>{geoStatus}</div>}
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.79rem', color: '#334155', display: 'grid', gap: '0.25rem' }}>
            {guidance.map((g, i) => <li key={i}>{g}</li>)}
          </ul>
        </div>
      </div>

      {/* Group Safety Check-In & SOS (only inside authenticated GroupTrip) */}
      {groupTrip && socket && (
        <div style={{ marginTop: '0.95rem', paddingTop: '0.95rem', borderTop: '1px solid #E2E8F0' }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <BellRing size={15} color="#0F766E" /> Group Safety Check-In &amp; Assistance Alert
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748B', marginBottom: '0.5rem' }}>
            Notifies members inside this authorized group only (offline members may not receive real-time alerts; always dial local emergency services for urgent help).
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
            <input placeholder="Current landmark / area" value={placeInput} onChange={(e) => setPlaceInput(e.target.value)} style={{ flex: 1, minWidth: '160px', padding: '0.4rem 0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }} />
            <input placeholder="Optional note" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} style={{ flex: 1, minWidth: '160px', padding: '0.4rem 0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }} />
            <button type="button" onClick={() => sendGroupAlert('check-in')} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.4rem 0.85rem', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
              Safety Check-In
            </button>
            <button type="button" onClick={() => sendGroupAlert('sos')} style={{ background: '#DC2626', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.4rem 0.85rem', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}>
              Group Assistance Alert
            </button>
          </div>
          {alertFeedback && <div style={{ fontSize: '0.79rem', color: '#0F766E', marginBottom: '0.5rem', fontWeight: 600 }}>{alertFeedback}</div>}
          {Array.isArray(groupTrip.safetyAlerts) && groupTrip.safetyAlerts.length > 0 && (
            <div style={{ display: 'grid', gap: '0.35rem', marginTop: '0.5rem' }}>
              {groupTrip.safetyAlerts.slice(0, 5).map((a) => (
                <div key={a.id} style={{ background: a.type === 'sos' ? '#FEF2F2' : '#F8FAFC', border: `1px solid ${a.type === 'sos' ? '#FECACA' : '#E2E8F0'}`, borderRadius: '8px', padding: '0.45rem 0.7rem', fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <div>
                    <strong>{a.userName}</strong> ({a.type.toUpperCase()}) at <strong>{a.place}</strong>
                    {a.note ? ` — ${a.note}` : ''}
                    {a.coordinates?.lat !== null && a.coordinates?.lat !== undefined ? ` [${a.coordinates.lat}, ${a.coordinates.lng}]` : ''}
                  </div>
                  <button type="button" onClick={() => handleAck(a.id)} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.73rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <CheckCircle2 size={12} color="#0F766E" /> Ack ({a.acknowledgedBy?.length || 0})
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SafetyLocalPulse;
