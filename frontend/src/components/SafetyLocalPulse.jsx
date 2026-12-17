import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ShieldAlert, PhoneCall, Hospital, ExternalLink, MapPin, CheckCircle2, BellRing, RefreshCw, Loader2, Download, Radio, Square, Check } from 'lucide-react';
import { getEmergencyContactsForCountry } from '../utils/emergencyContacts';
import { buildContextualSafetyGuidance, buildNearbyHospitalLinks, buildOfflineSafetyCardText } from '../utils/travelSafety';
import { acknowledgeSafetyAlertAPI, updateSosLocationAPI, manageSosAlertAPI } from '../services/api';

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const HOSPITAL_CACHE = new Map();
const HOSPITAL_CACHE_TTL_MS = 5 * 60 * 1000;
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

function makeClientAlertId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `alt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const SafetyLocalPulse = ({
  destination = '',
  country = 'India',
  weather = null,
  itinerary = [],
  startDate = null,
  endDate = null,
  travelMonth = null,
  accommodationName = '',
  accommodationAddress = '',
  regroupPoint = '',
  groupTrip = null,
  currentUserId = null,
  socket = null,
  token = null,
  onGroupUpdated = null
}) => {
  const [userCoords, setUserCoords] = useState(null);
  const [geoStatus, setGeoStatus] = useState(null);
  const [placeInput, setPlaceInput] = useState(destination || '');
  const [noteInput, setNoteInput] = useState('');
  const [shareLiveSos, setShareLiveSos] = useState(true);
  const [activeLiveAlertId, setActiveLiveAlertId] = useState(null);
  const [alertState, setAlertState] = useState({ status: 'idle', message: null, retryPayload: null });

  const sosWatchIdRef = useRef(null);
  const lastLocationSentMsRef = useRef(0);
  const sosMapContainerRef = useRef(null);
  const sosMapInstanceRef = useRef(null);
  const sosMarkerRef = useRef(null);
  const [selectedSosAlertId, setSelectedSosAlertId] = useState(null);

  const [showHospitalMap, setShowHospitalMap] = useState(false);
  const [hospitalLoading, setHospitalLoading] = useState(false);
  const [hospitalError, setHospitalError] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [hospitalCenter, setHospitalCenter] = useState(null);
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  const emergency = getEmergencyContactsForCountry(country);
  const guidance = buildContextualSafetyGuidance({ weather, itinerary });
  const hospitalLinks = buildNearbyHospitalLinks({ destination, userCoords });

  const loadNearbyHospitals = async () => {
    setShowHospitalMap(true);
    setHospitalLoading(true);
    setHospitalError(null);
    try {
      let center = userCoords;
      if (!center && Array.isArray(itinerary)) {
        for (const day of itinerary) {
          const actWithCoords = (day?.activities || []).find(
            (a) => Number.isFinite(a?.coordinates?.lat) && Number.isFinite(a?.coordinates?.lng)
          );
          if (actWithCoords) {
            center = { lat: actWithCoords.coordinates.lat, lng: actWithCoords.coordinates.lng };
            break;
          }
        }
      }
      if (!center && destination) {
        const query = encodeURIComponent(`${destination}${country ? `, ${country}` : ''}`);
        const nomRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${query}`, {
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
        });
        if (nomRes.ok) {
          const nomData = await nomRes.json();
          if (Array.isArray(nomData) && nomData[0]) {
            center = {
              lat: Number(nomData[0].lat),
              lng: Number(nomData[0].lon)
            };
          }
        }
      }
      if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
        setHospitals([]);
        setHospitalError('Could not resolve coordinates for this destination. Enable GPS opt-in or use the external Maps link.');
        setHospitalLoading(false);
        return;
      }
      setHospitalCenter(center);

      const cacheKey = `${center.lat.toFixed(3)},${center.lng.toFixed(3)}`;
      const cached = HOSPITAL_CACHE.get(cacheKey);
      if (cached && Date.now() - cached.ts < HOSPITAL_CACHE_TTL_MS) {
        setHospitals(cached.items);
        setHospitalLoading(false);
        return;
      }

      const overpassQuery = `[out:json][timeout:10];(node["amenity"~"hospital|clinic"](around:6000,${center.lat},${center.lng});way["amenity"~"hospital|clinic"](around:6000,${center.lat},${center.lng}););out center 15;`;
      let ovData = null;
      let lastErr = null;
      for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
          const ovRes = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(overpassQuery)}`,
            signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
          });
          if (!ovRes.ok) {
            lastErr = new Error(`Overpass HTTP ${ovRes.status}`);
            continue;
          }
          ovData = await ovRes.json();
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!ovData) {
        throw lastErr || new Error('All Overpass endpoints failed');
      }
      const elements = Array.isArray(ovData?.elements) ? ovData.elements : [];
      const parsed = elements
        .map((el) => {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const tags = el.tags || {};
          return {
            id: String(el.id),
            name: tags.name || (tags.amenity === 'clinic' ? 'Local Clinic' : 'Hospital / Medical Center'),
            amenity: tags.amenity || 'hospital',
            address: [tags['addr:street'], tags['addr:city']].filter(Boolean).join(', '),
            phone: tags.phone || tags['contact:phone'] || null,
            lat,
            lng,
            distanceKm: Number(haversineKm(center.lat, center.lng, lat, lng).toFixed(2))
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .slice(0, 10);

      HOSPITAL_CACHE.set(cacheKey, { ts: Date.now(), items: parsed });
      setHospitals(parsed);
    } catch {
      setHospitals([]);
      setHospitalError('Live OpenStreetMap Overpass hospital lookup is temporarily unavailable. Use the external Maps link as a fallback.');
    } finally {
      setHospitalLoading(false);
    }
  };

  useEffect(() => {
    if (!showHospitalMap || !hospitalCenter || !mapContainerRef.current) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const map = L.map(mapContainerRef.current).setView([hospitalCenter.lat, hospitalCenter.lng], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    L.circleMarker([hospitalCenter.lat, hospitalCenter.lng], {
      radius: 7,
      color: '#0F766E',
      fillColor: '#14B8A6',
      fillOpacity: 0.9
    })
      .bindPopup(userCoords ? 'Your Opt-In GPS Location' : `${destination || 'Destination'} Center`)
      .addTo(map);

    hospitals.forEach((h) => {
      L.circleMarker([h.lat, h.lng], {
        radius: 6,
        color: '#B91C1C',
        fillColor: '#EF4444',
        fillOpacity: 0.9
      })
        .bindPopup(`<strong>${h.name}</strong><br/>${h.distanceKm} km away${h.phone ? `<br/>${h.phone}` : ''}`)
        .addTo(map);
    });

    mapInstanceRef.current = map;
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [showHospitalMap, hospitalCenter, hospitals, userCoords, destination]);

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

  const stopLocationWatcher = () => {
    if (sosWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(sosWatchIdRef.current);
      sosWatchIdRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopLocationWatcher();
      if (sosMapInstanceRef.current) {
        sosMapInstanceRef.current.remove();
        sosMapInstanceRef.current = null;
        sosMarkerRef.current = null;
      }
    };
  }, []);

  const pushSosPosition = (alertId, coords) => {
    if (!groupTrip?._id || !alertId || !coords) return;
    const payload = {
      groupTripId: groupTrip._id,
      alertId,
      latitude: Number(coords.latitude.toFixed(6)),
      longitude: Number(coords.longitude.toFixed(6)),
      accuracy: Number.isFinite(coords.accuracy) ? Math.round(coords.accuracy) : null,
      capturedAt: new Date().toISOString()
    };
    if (socket?.connected) {
      socket.emit('group-trip:sos-location', payload, (ack) => {
        if (ack?.statusCode === 409 || ack?.statusCode === 410) {
          stopLocationWatcher();
          setActiveLiveAlertId(null);
        }
      });
    } else if (token) {
      updateSosLocationAPI(groupTrip._id, alertId, payload, token).catch(() => {});
    }
  };

  const startLocationWatcher = (alertId) => {
    stopLocationWatcher();
    if (!navigator.geolocation || !alertId) return;
    setActiveLiveAlertId(alertId);
    lastLocationSentMsRef.current = 0;
    sosWatchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastLocationSentMsRef.current < 10000 && lastLocationSentMsRef.current !== 0) return;
        lastLocationSentMsRef.current = now;
        setUserCoords({ lat: Number(pos.coords.latitude.toFixed(5)), lng: Number(pos.coords.longitude.toFixed(5)) });
        pushSosPosition(alertId, pos.coords);
      },
      () => {
        setGeoStatus('Live GPS unavailable; SOS remains active without fresh coordinates.');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  };

  const sendGroupAlert = (type, retryPayload = null) => {
    const basePayload = retryPayload || {
      clientAlertId: makeClientAlertId(),
      groupTripId: groupTrip?._id,
      type,
      isLive: type === 'sos' && shareLiveSos,
      place: (placeInput || destination || 'Current location').trim(),
      note: noteInput.trim(),
      ...(userCoords ? { latitude: userCoords.lat, longitude: userCoords.lng } : {})
    };

    if (!socket || !groupTrip?._id) {
      setAlertState({
        status: 'failed',
        message: 'Real-time connection is offline. Wait for reconnect and retry.',
        retryPayload: basePayload
      });
      return;
    }

    const emitWithPayload = (finalPayload) => {
      setAlertState({ status: 'pending', message: 'Sending safety alert to group...', retryPayload: finalPayload });
      let settled = false;
      const timeoutId = setTimeout(() => {
        if (!settled) {
          settled = true;
          setAlertState({
            status: 'failed',
            message: 'No acknowledgement from server (timed out). You can safely retry without duplicating.',
            retryPayload: finalPayload
          });
        }
      }, 7000);

      socket.emit('group-trip:safety-alert', finalPayload, (ack) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (ack?.success) {
          setAlertState({
            status: 'saved_and_broadcast',
            message: `${finalPayload.type === 'sos' ? 'Group SOS alert' : 'Safety check-in'} saved & broadcast to group members.`,
            retryPayload: null
          });
          setNoteInput('');
          if (finalPayload.type === 'sos' && finalPayload.isLive && ack.alert?.id) {
            setSelectedSosAlertId(ack.alert.id);
            startLocationWatcher(ack.alert.id);
          }
        } else {
          setAlertState({
            status: 'failed',
            message: ack?.message || 'Unable to send safety update.',
            retryPayload: finalPayload
          });
        }
      });
    };

    if (type === 'sos' && shareLiveSos && !userCoords && navigator.geolocation && !retryPayload) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6))
          };
          setUserCoords(coords);
          emitWithPayload({
            ...basePayload,
            latitude: coords.lat,
            longitude: coords.lng,
            accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null
          });
        },
        () => {
          setGeoStatus('Location permission denied or unavailable; sending SOS without GPS.');
          emitWithPayload(basePayload);
        },
        { timeout: 5000 }
      );
      return;
    }

    emitWithPayload(basePayload);
  };

  const handleManageSos = async (alertId, action) => {
    if (!groupTrip?._id || !token) return;
    try {
      const res = await manageSosAlertAPI(groupTrip._id, alertId, action, token);
      if (action === 'stop' || action === 'resolve') {
        if (activeLiveAlertId === alertId) {
          stopLocationWatcher();
          setActiveLiveAlertId(null);
        }
      } else if (action === 'renew') {
        startLocationWatcher(alertId);
      }
      if (res?.data && onGroupUpdated) onGroupUpdated(res.data);
    } catch (err) {
      setAlertState({ status: 'failed', message: err.message, retryPayload: null });
    }
  };

  const activeSosAlerts = Array.isArray(groupTrip?.safetyAlerts)
    ? groupTrip.safetyAlerts.filter((a) => a.type === 'sos' && Number.isFinite(a.coordinates?.lat) && Number.isFinite(a.coordinates?.lng))
    : [];
  const viewedSosAlert = activeSosAlerts.find((a) => a.id === selectedSosAlertId) || activeSosAlerts[0] || null;

  useEffect(() => {
    if (!viewedSosAlert || !sosMapContainerRef.current) {
      if (sosMapInstanceRef.current) {
        sosMapInstanceRef.current.remove();
        sosMapInstanceRef.current = null;
        sosMarkerRef.current = null;
      }
      return;
    }
    const { lat, lng } = viewedSosAlert.coordinates;
    if (!sosMapInstanceRef.current) {
      const map = L.map(sosMapContainerRef.current).setView([lat, lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(map);
      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        color: '#991B1B',
        fillColor: '#DC2626',
        fillOpacity: 0.9
      }).addTo(map);
      sosMapInstanceRef.current = map;
      sosMarkerRef.current = marker;
    } else if (sosMarkerRef.current) {
      sosMarkerRef.current.setLatLng([lat, lng]);
      sosMapInstanceRef.current.panTo([lat, lng]);
    }
    if (sosMarkerRef.current) {
      sosMarkerRef.current.bindPopup(
        `<strong>${viewedSosAlert.userName}</strong> (${(viewedSosAlert.status || 'active').toUpperCase()})<br/>${viewedSosAlert.place}`
      );
    }
  }, [viewedSosAlert?.id, viewedSosAlert?.coordinates?.lat, viewedSosAlert?.coordinates?.lng, viewedSosAlert?.status, viewedSosAlert?.userName, viewedSosAlert?.place]);

  const handleDownloadOfflineCard = () => {
    const content = buildOfflineSafetyCardText({
      destination: groupTrip?.destination || destination,
      country: groupTrip?.country || country,
      startDate: groupTrip?.startDate || startDate,
      endDate: groupTrip?.endDate || endDate,
      travelMonth: groupTrip?.travelMonth || travelMonth,
      emergency,
      accommodationName,
      accommodationAddress,
      regroupPoint,
      groupSafetyNotes: guidance.join('\n')
    });
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `TravelAI-Safety-Card-${(groupTrip?.destination || destination || 'trip').replace(/[^a-zA-Z0-9_-]/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
              <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '0.3rem' }}>
                Source: {emergency.source}
                {emergency.sourceUrl && (
                  <> — <a href={emergency.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#0F766E', fontWeight: 600 }}>Official Portal</a></>
                )}
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#475569' }}>{emergency.fallbackMessage}</p>
          )}
          <div style={{ fontSize: '0.72rem', color: '#991B1B', marginTop: '0.4rem', fontWeight: 600 }}>
            {emergency.disclaimer}
          </div>
          <button type="button" onClick={handleDownloadOfflineCard} style={{ marginTop: '0.55rem', background: '#fff', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '0.3rem 0.65rem', fontSize: '0.77rem', fontWeight: 600, color: '#0F766E', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <Download size={13} /> Download Offline Safety Card (.txt)
          </button>
        </div>

        {/* Nearby Hospitals & Contextual Guidance */}
        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.9rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Hospital size={15} color="#0F766E" /> Medical Assistance &amp; Precautions
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.55rem' }}>
            <button type="button" onClick={loadNearbyHospitals} disabled={hospitalLoading} style={{ fontSize: '0.78rem', fontWeight: 600, color: '#fff', background: '#0F766E', border: 'none', borderRadius: '8px', padding: '0.32rem 0.65rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              {hospitalLoading ? <Loader2 size={12} className="spin" /> : <Hospital size={12} />} Find Nearby Hospitals (Map)
            </button>
            <a href={hospitalLinks.googleMapsUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.78rem', fontWeight: 600, color: '#0F766E', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '0.28rem 0.6rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              External Maps Fallback <ExternalLink size={12} />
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

      {showHospitalMap && (
        <div style={{ marginTop: '0.95rem', background: '#F8FAFC', border: '1px solid #CBD5E1', borderRadius: '12px', padding: '0.9rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.55rem' }}>
            <strong style={{ fontSize: '0.88rem', color: '#0F172A' }}>
              Nearby Hospitals &amp; Clinics ({userCoords ? 'Opt-In GPS' : destination || country})
            </strong>
            <button type="button" onClick={() => setShowHospitalMap(false)} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.2rem 0.55rem', fontSize: '0.74rem', cursor: 'pointer' }}>
              Hide Map
            </button>
          </div>
          {hospitalLoading ? (
            <div style={{ fontSize: '0.82rem', color: '#475569', padding: '0.75rem 0' }}>Querying OpenStreetMap Overpass medical facilities within 6 km...</div>
          ) : hospitalError ? (
            <div style={{ fontSize: '0.8rem', color: '#92400E', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '0.55rem 0.75rem' }}>
              {hospitalError}{' '}
              <a href={hospitalLinks.googleMapsUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#0F766E', fontWeight: 600 }}>Open in Google Maps</a>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
              <div ref={mapContainerRef} style={{ height: '220px', borderRadius: '10px', border: '1px solid #CBD5E1', overflow: 'hidden' }} />
              <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'grid', gap: '0.4rem' }}>
                {hospitals.length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                    No hospitals or clinics indexed in OpenStreetMap within 6 km.{' '}
                    <a href={hospitalLinks.googleMapsUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#0F766E', fontWeight: 600 }}>Search External Maps</a>
                  </div>
                ) : hospitals.map((h) => (
                  <div key={h.id} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '0.45rem 0.65rem', fontSize: '0.78rem' }}>
                    <div style={{ fontWeight: 700, color: '#0F172A' }}>{h.name}</div>
                    <div style={{ color: '#0F766E', fontWeight: 600 }}>{h.distanceKm} km away • {h.amenity}</div>
                    {h.address && <div style={{ color: '#64748B' }}>{h.address}</div>}
                    {h.phone && <div style={{ color: '#334155' }}>Tel: {h.phone}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{ fontSize: '0.7rem', color: '#64748B', marginTop: '0.45rem' }}>
            Data source: OpenStreetMap &amp; Overpass API (ODbL). Availability and emergency capacity are not guaranteed; always dial local emergency numbers for urgent care.
          </div>
        </div>
      )}

      {/* Group Safety Check-In & SOS (only inside authenticated GroupTrip) */}
      {groupTrip && socket && (
        <div style={{ marginTop: '0.95rem', paddingTop: '0.95rem', borderTop: '1px solid #E2E8F0' }}>
          <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <BellRing size={15} color="#0F766E" /> Group Safety Check-In &amp; Assistance Alert
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748B', marginBottom: '0.5rem' }}>
            Notifies members inside this authorized group only; TravelAI does not contact emergency responders automatically. Browser live location sharing may stop if the app is suspended, closed, or disconnected.
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: '#334155', fontWeight: 600, marginBottom: '0.55rem' }}>
            <input type="checkbox" checked={shareLiveSos} onChange={(e) => setShareLiveSos(e.target.checked)} />
            Enable opt-in live GPS updates (~10s throttle, 60-min auto-expiry) when sending SOS
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
            <input placeholder="Current landmark / area" value={placeInput} onChange={(e) => setPlaceInput(e.target.value)} style={{ flex: 1, minWidth: '160px', padding: '0.4rem 0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }} />
            <input placeholder="Optional note" value={noteInput} onChange={(e) => setNoteInput(e.target.value)} style={{ flex: 1, minWidth: '160px', padding: '0.4rem 0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }} />
            <button type="button" disabled={alertState.status === 'pending'} onClick={() => sendGroupAlert('check-in')} style={{ background: '#0F766E', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.4rem 0.85rem', fontSize: '0.82rem', fontWeight: 600, cursor: 'pointer' }}>
              {alertState.status === 'pending' ? 'Sending...' : 'Safety Check-In'}
            </button>
            <button type="button" disabled={alertState.status === 'pending'} onClick={() => sendGroupAlert('sos')} style={{ background: '#DC2626', color: '#fff', border: 'none', borderRadius: '8px', padding: '0.4rem 0.85rem', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}>
              Group Assistance Alert
            </button>
          </div>
          {alertState.message && (
            <div style={{ fontSize: '0.79rem', color: alertState.status === 'failed' ? '#B91C1C' : alertState.status === 'pending' ? '#92400E' : '#0F766E', marginBottom: '0.5rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>{alertState.message}</span>
              {alertState.status === 'failed' && alertState.retryPayload && (
                <button type="button" onClick={() => sendGroupAlert(alertState.retryPayload.type, alertState.retryPayload)} style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', borderRadius: '6px', padding: '0.18rem 0.55rem', fontSize: '0.74rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                  <RefreshCw size={12} /> Retry
                </button>
              )}
            </div>
          )}
          {viewedSosAlert && (
            <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '12px', padding: '0.75rem', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
                <strong style={{ fontSize: '0.85rem', color: '#991B1B', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Radio size={14} /> SOS Live Map — {viewedSosAlert.userName} ({(viewedSosAlert.status || 'active').toUpperCase()})
                </strong>
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  {viewedSosAlert.accuracy !== null && viewedSosAlert.accuracy !== undefined && (
                    <span style={{ fontSize: '0.73rem', color: '#475569' }}>±{viewedSosAlert.accuracy}m</span>
                  )}
                  {viewedSosAlert.lastUpdatedAt && (
                    <span style={{ fontSize: '0.73rem', color: '#475569' }}>
                      Updated: {new Date(viewedSosAlert.lastUpdatedAt).toLocaleTimeString()}
                    </span>
                  )}
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${viewedSosAlert.coordinates.lat},${viewedSosAlert.coordinates.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.74rem', fontWeight: 600, color: '#0F766E', background: '#fff', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.18rem 0.5rem', textDecoration: 'none' }}
                  >
                    Directions <ExternalLink size={11} />
                  </a>
                </div>
              </div>
              {viewedSosAlert.status === 'active' && viewedSosAlert.isLive && viewedSosAlert.lastUpdatedAt && (Date.now() - new Date(viewedSosAlert.lastUpdatedAt).getTime() > 45000) && (
                <div style={{ fontSize: '0.74rem', color: '#92400E', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '6px', padding: '0.3rem 0.55rem', marginBottom: '0.45rem' }}>
                  Stale location warning: no fresh GPS update received in the last 45 seconds.
                </div>
              )}
              <div ref={sosMapContainerRef} style={{ height: '200px', borderRadius: '8px', border: '1px solid #FECACA', overflow: 'hidden' }} />
            </div>
          )}
          {Array.isArray(groupTrip.safetyAlerts) && groupTrip.safetyAlerts.length > 0 && (
            <div style={{ display: 'grid', gap: '0.35rem', marginTop: '0.5rem' }}>
              {groupTrip.safetyAlerts.slice(0, 6).map((a) => {
                const isSender = currentUserId && String(a.user) === String(currentUserId);
                const alertStatus = a.status || 'active';
                return (
                  <div key={a.id} style={{ background: a.type === 'sos' ? '#FEF2F2' : '#F8FAFC', border: `1px solid ${a.type === 'sos' ? '#FECACA' : '#E2E8F0'}`, borderRadius: '8px', padding: '0.45rem 0.7rem', fontSize: '0.78rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <div>
                      <strong>{a.userName}</strong> ({a.type.toUpperCase()} • {alertStatus}) — Planned Destination: <strong>{destination}</strong> • Entered Landmark: <strong>{a.place}</strong>
                      {a.note ? ` — ${a.note}` : ''}
                      {a.coordinates?.lat !== null && a.coordinates?.lat !== undefined && !a.coordinatesRedacted
                        ? ` • Live GPS: [${a.coordinates.lat}, ${a.coordinates.lng}]`
                        : ' • GPS: Not attached'}
                      <span style={{ marginLeft: '0.45rem', fontSize: '0.7rem', padding: '0.1rem 0.4rem', borderRadius: '999px', background: (a.acknowledgedBy?.length || 0) > 0 ? '#DCFCE7' : '#E0F2FE', color: (a.acknowledgedBy?.length || 0) > 0 ? '#166534' : '#0369A1', fontWeight: 600 }}>
                        {(a.acknowledgedBy?.length || 0) > 0 ? 'Acknowledged' : 'Saved & Broadcast'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {a.type === 'sos' && a.coordinates?.lat !== null && (
                        <button type="button" onClick={() => setSelectedSosAlertId(a.id)} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.73rem', cursor: 'pointer' }}>
                          Map
                        </button>
                      )}
                      {a.type === 'sos' && isSender && alertStatus === 'active' && a.isLive && (
                        <button type="button" onClick={() => handleManageSos(a.id, 'stop')} style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.73rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                          <Square size={11} /> Stop
                        </button>
                      )}
                      {a.type === 'sos' && isSender && (alertStatus === 'stopped' || alertStatus === 'expired') && (
                        <button type="button" onClick={() => handleManageSos(a.id, 'renew')} style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#0F766E', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.73rem', cursor: 'pointer' }}>
                          Renew 60m
                        </button>
                      )}
                      {a.type === 'sos' && isSender && alertStatus !== 'resolved' && (
                        <button type="button" onClick={() => handleManageSos(a.id, 'resolve')} style={{ background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.73rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                          <Check size={11} /> Resolve
                        </button>
                      )}
                      <button type="button" onClick={() => handleAck(a.id)} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.73rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <CheckCircle2 size={12} color="#0F766E" /> Ack ({a.acknowledgedBy?.length || 0})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SafetyLocalPulse;
