import React, { useContext, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Plane, Train, Bus, BedDouble, ExternalLink, Search, Info, Loader2, RefreshCw, Star, Building2 } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import NotificationBell from '../components/NotificationBell';
import ProfileMenu from '../components/ProfileMenu';
import { searchFlightsAPI, searchHotelsAPI, estimateTransportAPI } from '../services/api';
import { formatCostRange, formatCurrency } from '../utils/budgetFormatters';

const TravelSearch = () => {
  const { token, logout } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const [tab, setTab] = useState('flights');
  const [loading, setLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);
  const [result, setResult] = useState(null);
  const reqSeqRef = useRef(0);

  const [flightForm, setFlightForm] = useState({ origin: 'HYD', destination: 'GOI', departureDate: '', returnDate: '', adults: 1, tripType: 'round_trip', currency: 'INR' });
  const [surfaceForm, setSurfaceForm] = useState({ source: 'Hyderabad', destination: 'Goa', date: '', travelerCount: 2, journeyType: 'round_trip', currency: 'INR' });
  const [hotelForm, setHotelForm] = useState({ destination: 'Goa', checkInDate: '', checkOutDate: '', adults: 2, rooms: 1, currency: 'INR' });

  const buildFallbackUrl = () => {
    if (tab === 'flights') {
      const o = encodeURIComponent(flightForm.origin.trim().toUpperCase());
      const d = encodeURIComponent(flightForm.destination.trim().toUpperCase());
      return `https://www.google.com/travel/flights?q=Flights%20to%20${d}%20from%20${o}`;
    }
    if (tab === 'hotels') {
      const q = encodeURIComponent(hotelForm.destination.trim());
      return `https://www.google.com/travel/hotels?q=${q}${hotelForm.checkInDate ? `&checkin=${hotelForm.checkInDate}` : ''}${hotelForm.checkOutDate ? `&checkout=${hotelForm.checkOutDate}` : ''}&adults=${hotelForm.adults}&curr=${hotelForm.currency}`;
    }
    return null;
  };

  const executeSearch = async () => {
    if (loading) return;
    const seq = ++reqSeqRef.current;
    setLoading(true);
    setErrorInfo(null);
    setResult(null);

    try {
      if (tab === 'flights') {
        if (flightForm.tripType === 'round_trip' && flightForm.returnDate && flightForm.departureDate && flightForm.returnDate < flightForm.departureDate) {
          throw new Error('Return date must be on or after departure date.');
        }
        const res = await searchFlightsAPI(flightForm, token);
        if (seq !== reqSeqRef.current) return;
        setResult({ type: 'flights', data: res });
      } else if (tab === 'hotels') {
        if (!hotelForm.checkInDate || !hotelForm.checkOutDate || hotelForm.checkOutDate <= hotelForm.checkInDate) {
          throw new Error('Check-out date must be after check-in date.');
        }
        const res = await searchHotelsAPI(hotelForm, token);
        if (seq !== reqSeqRef.current) return;
        setResult({ type: 'hotels', data: res });
      } else {
        const est = await estimateTransportAPI({
          source: surfaceForm.source,
          destination: surfaceForm.destination,
          travelerCount: surfaceForm.travelerCount,
          transportPreference: tab === 'trains' ? 'train' : 'bus',
          journeyType: surfaceForm.journeyType,
          currency: surfaceForm.currency
        }, token);
        if (seq !== reqSeqRef.current) return;
        setResult({ type: tab, data: est });
      }
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setErrorInfo({
        message: err.message || 'Search failed.',
        externalSearchUrl: err.externalSearchUrl || buildFallbackUrl()
      });
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    executeSearch();
  };

  const flightsList = [
    ...(Array.isArray(result?.data?.best_flights) ? result.data.best_flights : []),
    ...(Array.isArray(result?.data?.other_flights) ? result.data.other_flights : [])
  ];
  const hotelsList = Array.isArray(result?.data?.properties) ? result.data.properties : [];

  return (
    <div style={{ minHeight: '100vh', background: '#EEF2F6', color: '#0F172A' }}>
      <header className="glass-navbar" style={{ padding: '0.85rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <Link to="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none', color: '#0F172A', fontWeight: 800, fontSize: '1.15rem' }}>
          <span style={{ background: '#0F766E', color: '#fff', padding: '0.35rem', borderRadius: '8px', display: 'inline-flex' }}><Compass size={18} /></span>
          TravelAI
        </Link>
        <nav style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to="/dashboard" className="nav-pill">{t('nav.home', 'Home')}</Link>
          <Link to="/plan-trip" className="nav-pill">{t('nav.planTrip', 'Plan Trip')}</Link>
          <Link to="/explore-destinations" className="nav-pill">{t('nav.explore', 'Explore')}</Link>
          <Link to="/travel-search" className="nav-pill active">{t('nav.search', 'Search')}</Link>
          <Link to="/group-trips" className="nav-pill">{t('nav.groupTrips', 'Group Trips')}</Link>
          <Link to="/my-trips" className="nav-pill">{t('nav.myTrips', 'My Trips')}</Link>
          <LanguageSelector />
          <NotificationBell />
          <ProfileMenu />
          <button type="button" onClick={logout} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.82rem' }}>{t('nav.logout', 'Logout')}</button>
        </nav>
      </header>

      <main style={{ maxWidth: '1000px', margin: '0 auto', padding: '1.5rem' }}>
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.6rem', fontWeight: 800 }}>{t('search.title', 'Standalone Travel Search')}</h1>
        <p style={{ margin: '0 0 1rem', color: '#475569', fontSize: '0.9rem' }}>
          {t('search.subtitle', 'Check flight, train, bus, and hotel guidance with verified external discovery links. No direct booking or payment is processed here.')}
        </p>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          {[
            { id: 'flights', label: t('search.flights', 'Flights'), icon: <Plane size={15} /> },
            { id: 'trains', label: t('search.trains', 'Trains'), icon: <Train size={15} /> },
            { id: 'buses', label: t('search.buses', 'Buses'), icon: <Bus size={15} /> },
            { id: 'hotels', label: t('search.hotels', 'Hotels'), icon: <BedDouble size={15} /> }
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => { setTab(item.id); setResult(null); setErrorInfo(null); }}
              style={{
                padding: '0.5rem 1rem', borderRadius: '10px', fontWeight: 600, cursor: 'pointer',
                border: '1px solid #CBD5E1',
                background: tab === item.id ? '#0F766E' : '#fff',
                color: tab === item.id ? '#fff' : '#0F172A',
                display: 'inline-flex', alignItems: 'center', gap: '0.4rem'
              }}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.25rem', marginBottom: '1.25rem' }}>
          {tab === 'flights' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' }}>
              <div>
                <label htmlFor="fl-orig" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Origin IATA</label>
                <input id="fl-orig" required maxLength={3} placeholder="HYD" value={flightForm.origin} onChange={(e) => setFlightForm({ ...flightForm, origin: e.target.value.toUpperCase() })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="fl-dest" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Destination IATA</label>
                <input id="fl-dest" required maxLength={3} placeholder="GOI" value={flightForm.destination} onChange={(e) => setFlightForm({ ...flightForm, destination: e.target.value.toUpperCase() })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="fl-type" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Trip Type</label>
                <select id="fl-type" value={flightForm.tripType} onChange={(e) => setFlightForm({ ...flightForm, tripType: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                  <option value="round_trip">Round Trip</option>
                  <option value="one_way">One Way</option>
                </select>
              </div>
              <div>
                <label htmlFor="fl-dep" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Departure Date</label>
                <input id="fl-dep" required type="date" value={flightForm.departureDate} onChange={(e) => setFlightForm({ ...flightForm, departureDate: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              {flightForm.tripType === 'round_trip' && (
                <div>
                  <label htmlFor="fl-ret" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Return Date</label>
                  <input id="fl-ret" required type="date" value={flightForm.returnDate} onChange={(e) => setFlightForm({ ...flightForm, returnDate: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
                </div>
              )}
              <div>
                <label htmlFor="fl-pax" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Passengers</label>
                <input id="fl-pax" type="number" min={1} max={9} value={flightForm.adults} onChange={(e) => setFlightForm({ ...flightForm, adults: Number(e.target.value) })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
            </div>
          )}

          {(tab === 'trains' || tab === 'buses') && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem' }}>
              <div>
                <label htmlFor="sf-src" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Source City</label>
                <input id="sf-src" required placeholder="Source City" value={surfaceForm.source} onChange={(e) => setSurfaceForm({ ...surfaceForm, source: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="sf-dst" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Destination City</label>
                <input id="sf-dst" required placeholder="Destination City" value={surfaceForm.destination} onChange={(e) => setSurfaceForm({ ...surfaceForm, destination: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="sf-jt" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Journey Type</label>
                <select id="sf-jt" value={surfaceForm.journeyType} onChange={(e) => setSurfaceForm({ ...surfaceForm, journeyType: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }}>
                  <option value="round_trip">Round Trip</option>
                  <option value="one_way">One Way</option>
                </select>
              </div>
              <div>
                <label htmlFor="sf-date" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Travel Date (Optional)</label>
                <input id="sf-date" type="date" value={surfaceForm.date} onChange={(e) => setSurfaceForm({ ...surfaceForm, date: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="sf-pax" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Travelers</label>
                <input id="sf-pax" type="number" min={1} max={20} value={surfaceForm.travelerCount} onChange={(e) => setSurfaceForm({ ...surfaceForm, travelerCount: Number(e.target.value) })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
            </div>
          )}

          {tab === 'hotels' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.65rem' }}>
              <div>
                <label htmlFor="ht-dst" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Destination City</label>
                <input id="ht-dst" required placeholder="Destination City" value={hotelForm.destination} onChange={(e) => setHotelForm({ ...hotelForm, destination: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="ht-in" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Check-In Date</label>
                <input id="ht-in" required type="date" value={hotelForm.checkInDate} onChange={(e) => setHotelForm({ ...hotelForm, checkInDate: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="ht-out" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Check-Out Date</label>
                <input id="ht-out" required type="date" value={hotelForm.checkOutDate} onChange={(e) => setHotelForm({ ...hotelForm, checkOutDate: e.target.value })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="ht-gst" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Guests</label>
                <input id="ht-gst" type="number" min={1} max={9} value={hotelForm.adults} onChange={(e) => setHotelForm({ ...hotelForm, adults: Number(e.target.value) })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
              <div>
                <label htmlFor="ht-rms" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '0.2rem' }}>Rooms</label>
                <input id="ht-rms" type="number" min={1} max={8} value={hotelForm.rooms} onChange={(e) => setHotelForm({ ...hotelForm, rooms: Number(e.target.value) })} style={{ width: '100%', padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              </div>
            </div>
          )}

          <button type="submit" disabled={loading} style={{ marginTop: '0.85rem', background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.55rem 1.2rem', fontWeight: 700, cursor: loading ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            {loading ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
            {loading ? 'Searching...' : 'Search'}
          </button>
        </form>

        {errorInfo && (
          <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.9rem 1rem', borderRadius: '12px', marginBottom: '1rem' }}>
            <div style={{ fontWeight: 600, marginBottom: '0.45rem' }}>{errorInfo.message}</div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {errorInfo.externalSearchUrl && (
                <a href={errorInfo.externalSearchUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#0F766E', background: '#ECFDF5', border: '1px solid #A7F3D0', padding: '0.35rem 0.75rem', borderRadius: '8px', fontWeight: 700, fontSize: '0.82rem', textDecoration: 'none' }}>
                  Open External Search <ExternalLink size={13} />
                </a>
              )}
              <button type="button" onClick={executeSearch} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#fff', border: '1px solid #FECACA', color: '#991B1B', padding: '0.35rem 0.75rem', borderRadius: '8px', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}>
                <RefreshCw size={13} /> Retry Search
              </button>
            </div>
          </div>
        )}

        {result && (
          <div style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.15rem' }}>
            {result.type === 'flights' && (
              <div>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>
                  {result.data.providerAvailable ? `Live Flight Results (${result.data.provider})` : 'External Flight Discovery Link'}
                </div>
                {result.data.fallbackOnly && (
                  <p style={{ fontSize: '0.85rem', color: '#475569' }}>{result.data.message}</p>
                )}
                {result.data.providerAvailable && flightsList.length > 0 && (
                  <div style={{ display: 'grid', gap: '0.6rem', marginBottom: '0.75rem' }}>
                    <div style={{ fontSize: '0.76rem', color: '#64748B' }}>
                      Fares shown are provider-reported {flightForm.tripType === 'round_trip' ? 'round-trip' : 'one-way'} estimates for {flightForm.adults} traveler(s) in {flightForm.currency}.
                    </div>
                    {flightsList.slice(0, 6).map((fl, idx) => {
                      const firstLeg = fl.flights?.[0];
                      const lastLeg = fl.flights?.[fl.flights.length - 1];
                      const stops = Array.isArray(fl.layovers) ? fl.layovers.length : Math.max(0, (fl.flights?.length || 1) - 1);
                      const depTime = firstLeg?.departure_airport?.time || '';
                      const arrTime = lastLeg?.arrival_airport?.time || '';
                      const depCode = firstLeg?.departure_airport?.id || flightForm.origin.toUpperCase();
                      const arrCode = lastLeg?.arrival_airport?.id || flightForm.destination.toUpperCase();
                      return (
                        <div key={idx} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.7rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.83rem' }}>
                          <div>
                            <div style={{ fontWeight: 700, color: '#0F172A' }}>
                              {firstLeg?.airline || 'Flight Option'} • {stops === 0 ? 'Non-stop' : `${stops} stop${stops > 1 ? 's' : ''}`} • {fl.total_duration ? `${fl.total_duration} min` : 'Duration N/A'}
                            </div>
                            <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '0.15rem' }}>
                              {depCode}{depTime ? ` (${depTime})` : ''} → {arrCode}{arrTime ? ` (${arrTime})` : ''}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <strong style={{ color: '#0F766E', fontSize: '0.92rem' }}>{fl.price ? `${flightForm.currency} ${fl.price}` : 'Price N/A'}</strong>
                            <div style={{ fontSize: '0.7rem', color: '#64748B' }}>
                              {flightForm.tripType === 'round_trip' ? 'Round-trip' : 'One-way'} ({flightForm.adults} {Number(flightForm.adults) === 1 ? 'traveler' : 'travelers'})
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {result.data.providerAvailable && flightsList.length === 0 && (
                  <p style={{ fontSize: '0.85rem', color: '#475569' }}>No live flight options returned for these dates. Use the Google Flights link below.</p>
                )}
                {result.data.externalSearchUrl && (
                  <a href={result.data.externalSearchUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#0F766E', fontWeight: 700 }}>
                    Open Google Flights <ExternalLink size={14} />
                  </a>
                )}
              </div>
            )}

            {result.type === 'hotels' && (
              <div>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>
                  {result.data.providerAvailable ? `Live Hotel Results (${result.data.provider})` : 'External Hotel Discovery Link'}
                </div>
                {result.data.fallbackOnly && (
                  <p style={{ fontSize: '0.85rem', color: '#475569' }}>{result.data.message}</p>
                )}
                {result.data.providerAvailable && hotelsList.length > 0 && (
                  <div>
                    <div style={{ fontSize: '0.76rem', color: '#64748B', marginBottom: '0.6rem' }}>
                      Rates shown are provider-reported per-night estimates (verify whether taxes and all {hotelForm.rooms} requested room(s) are included before booking).
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
                      {hotelsList.slice(0, 6).map((prop, idx) => (
                        <div key={idx} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.7rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, fontSize: '0.85rem' }}>
                            <Building2 size={14} color="#0F766E" />
                            <span>{prop.name}</span>
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '0.25rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                            {prop.overall_rating && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                <Star size={12} color="#D97706" /> {prop.overall_rating}
                              </span>
                            )}
                            {prop.rate_per_night?.lowest && (
                              <span style={{ fontWeight: 700, color: '#0F766E' }}>{prop.rate_per_night.lowest}/night (room rate)</span>
                            )}
                            {prop.total_rate?.lowest && (
                              <span style={{ color: '#334155', fontWeight: 600 }}>Total stay: {prop.total_rate.lowest}</span>
                            )}
                          </div>
                          {prop.link && (
                            <a href={prop.link} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: '0.35rem', fontSize: '0.76rem', color: '#0F766E', fontWeight: 600 }}>
                              View Listing →
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {result.data.providerAvailable && hotelsList.length === 0 && (
                  <p style={{ fontSize: '0.85rem', color: '#475569' }}>No live hotel properties returned for these dates. Try the external Google Hotels link below.</p>
                )}
                {result.data.externalSearchUrl && (
                  <a href={result.data.externalSearchUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#0F766E', fontWeight: 700 }}>
                    Open Google Hotels <ExternalLink size={14} />
                  </a>
                )}
              </div>
            )}

            {(result.type === 'trains' || result.type === 'buses') && (
              <div>
                <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>
                  {result.data.status === 'unsupported_route'
                    ? `Overland Route Unavailable (${surfaceForm.source} → ${surfaceForm.destination})`
                    : `${surfaceForm.journeyType === 'one_way' ? 'One-Way' : 'Round-Trip'} Group Estimate (${surfaceForm.travelerCount} ${surfaceForm.travelerCount === 1 ? 'traveler' : 'travelers'}): ${formatCostRange(result.data.estimatedMin, result.data.estimatedMax, result.data.currency)} (${result.data.distanceKm} km)`}
                </div>
                {Array.isArray(result.data.limitations) && result.data.limitations.length > 0 && (
                  <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', borderRadius: '8px', padding: '0.5rem 0.7rem', fontSize: '0.79rem', marginBottom: '0.5rem' }}>
                    {result.data.limitations.join(' ')}
                  </div>
                )}
                {result.data.perPersonEstimate && (
                  <div style={{ fontSize: '0.82rem', color: '#0F766E', fontWeight: 600, marginBottom: '0.45rem' }}>
                    Reference Per-Person Estimate: ~{formatCurrency(result.data.perPersonEstimate, result.data.currency)} ({surfaceForm.journeyType === 'one_way' ? 'One Way' : 'Round Trip'})
                  </div>
                )}
                <div style={{ fontSize: '0.8rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.6rem' }}>
                  <Info size={14} /> Live train/bus schedules and seat availability are not verified internally. Use official portals below.
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <a href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noopener noreferrer" style={{ padding: '0.35rem 0.75rem', borderRadius: '8px', background: '#F0FDFA', border: '1px solid #99F6E4', color: '#0F766E', fontWeight: 600, fontSize: '0.82rem', textDecoration: 'none' }}>
                    IRCTC Trains →
                  </a>
                  <a href={`https://www.redbus.in/bus-tickets/${encodeURIComponent(surfaceForm.source.toLowerCase())}-to-${encodeURIComponent(surfaceForm.destination.toLowerCase())}`} target="_blank" rel="noopener noreferrer" style={{ padding: '0.35rem 0.75rem', borderRadius: '8px', background: '#F0FDFA', border: '1px solid #99F6E4', color: '#0F766E', fontWeight: 600, fontSize: '0.82rem', textDecoration: 'none' }}>
                    redBus Discovery →
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default TravelSearch;
