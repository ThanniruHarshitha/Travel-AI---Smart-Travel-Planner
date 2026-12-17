import React, { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Plane, Train, Bus, BedDouble, ExternalLink, Search, Info, Loader2 } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { LanguageContext } from '../context/LanguageContext';
import LanguageSelector from '../components/LanguageSelector';
import ProfileMenu from '../components/ProfileMenu';
import { searchFlightsAPI, searchHotelsAPI, estimateTransportAPI } from '../services/api';
import { formatCostRange } from '../utils/budgetFormatters';

const TravelSearch = () => {
  const { token, logout } = useContext(AuthContext);
  const { t } = useContext(LanguageContext);
  const [tab, setTab] = useState('flights');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const [flightForm, setFlightForm] = useState({ origin: 'HYD', destination: 'GOI', departureDate: '', returnDate: '', adults: 1, tripType: 'round_trip', currency: 'INR' });
  const [surfaceForm, setSurfaceForm] = useState({ source: 'Hyderabad', destination: 'Goa', date: '', travelerCount: 2, currency: 'INR' });
  const [hotelForm, setHotelForm] = useState({ destination: 'Goa', checkInDate: '', checkOutDate: '', adults: 2, rooms: 1, currency: 'INR' });

  const handleSearch = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      if (tab === 'flights') {
        const res = await searchFlightsAPI(flightForm, token);
        setResult({ type: 'flights', data: res });
      } else if (tab === 'hotels') {
        const res = await searchHotelsAPI(hotelForm, token);
        setResult({ type: 'hotels', data: res });
      } else {
        const est = await estimateTransportAPI({
          source: surfaceForm.source,
          destination: surfaceForm.destination,
          travelerCount: surfaceForm.travelerCount,
          transportPreference: tab === 'trains' ? 'train' : 'bus',
          journeyType: 'round_trip',
          currency: surfaceForm.currency
        }, token);
        setResult({ type: tab, data: est });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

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
          <ProfileMenu />
          <button type="button" onClick={logout} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.82rem' }}>{t('nav.logout', 'Logout')}</button>
        </nav>
      </header>

      <main style={{ maxWidth: '1000px', margin: '0 auto', padding: '1.5rem' }}>
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.6rem', fontWeight: 800 }}>Standalone Travel Search</h1>
        <p style={{ margin: '0 0 1rem', color: '#475569', fontSize: '0.9rem' }}>
          Check flight, train, bus, and hotel guidance with verified external discovery links. No direct booking or payment is processed here.
        </p>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          {[
            { id: 'flights', label: 'Flights', icon: <Plane size={15} /> },
            { id: 'trains', label: 'Trains', icon: <Train size={15} /> },
            { id: 'buses', label: 'Buses', icon: <Bus size={15} /> },
            { id: 'hotels', label: 'Hotels', icon: <BedDouble size={15} /> }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTab(t.id); setResult(null); setError(null); }}
              style={{
                padding: '0.5rem 1rem', borderRadius: '10px', fontWeight: 600, cursor: 'pointer',
                border: '1px solid #CBD5E1',
                background: tab === t.id ? '#0F766E' : '#fff',
                color: tab === t.id ? '#fff' : '#0F172A',
                display: 'inline-flex', alignItems: 'center', gap: '0.4rem'
              }}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearch} style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.25rem', marginBottom: '1.25rem' }}>
          {tab === 'flights' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.65rem' }}>
              <input required maxLength={3} placeholder="Origin IATA (e.g. HYD)" value={flightForm.origin} onChange={(e) => setFlightForm({ ...flightForm, origin: e.target.value.toUpperCase() })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input required maxLength={3} placeholder="Dest IATA (e.g. GOI)" value={flightForm.destination} onChange={(e) => setFlightForm({ ...flightForm, destination: e.target.value.toUpperCase() })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input required type="date" value={flightForm.departureDate} onChange={(e) => setFlightForm({ ...flightForm, departureDate: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input type="date" value={flightForm.returnDate} onChange={(e) => setFlightForm({ ...flightForm, returnDate: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input type="number" min={1} max={9} value={flightForm.adults} onChange={(e) => setFlightForm({ ...flightForm, adults: Number(e.target.value) })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
          )}

          {(tab === 'trains' || tab === 'buses') && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.65rem' }}>
              <input required placeholder="Source City" value={surfaceForm.source} onChange={(e) => setSurfaceForm({ ...surfaceForm, source: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input required placeholder="Destination City" value={surfaceForm.destination} onChange={(e) => setSurfaceForm({ ...surfaceForm, destination: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input type="date" value={surfaceForm.date} onChange={(e) => setSurfaceForm({ ...surfaceForm, date: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input type="number" min={1} max={20} value={surfaceForm.travelerCount} onChange={(e) => setSurfaceForm({ ...surfaceForm, travelerCount: Number(e.target.value) })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
          )}

          {tab === 'hotels' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem' }}>
              <input required placeholder="Destination City" value={hotelForm.destination} onChange={(e) => setHotelForm({ ...hotelForm, destination: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input required type="date" value={hotelForm.checkInDate} onChange={(e) => setHotelForm({ ...hotelForm, checkInDate: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input required type="date" value={hotelForm.checkOutDate} onChange={(e) => setHotelForm({ ...hotelForm, checkOutDate: e.target.value })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input type="number" min={1} max={9} value={hotelForm.adults} onChange={(e) => setHotelForm({ ...hotelForm, adults: Number(e.target.value) })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
              <input type="number" min={1} max={8} value={hotelForm.rooms} onChange={(e) => setHotelForm({ ...hotelForm, rooms: Number(e.target.value) })} style={{ padding: '0.5rem', borderRadius: '10px', border: '1px solid #CBD5E1' }} />
            </div>
          )}

          <button type="submit" disabled={loading} style={{ marginTop: '0.85rem', background: '#0F766E', color: '#fff', border: 'none', borderRadius: '10px', padding: '0.55rem 1.2rem', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            {loading ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
            {loading ? 'Searching...' : 'Search'}
          </button>
        </form>

        {error && <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', padding: '0.75rem', borderRadius: '12px', marginBottom: '1rem' }}>{error}</div>}

        {result && (
          <div style={{ background: '#fff', border: '1px solid #CBD5E1', borderRadius: '16px', padding: '1.15rem' }}>
            {(result.type === 'flights' || result.type === 'hotels') && (
              <div>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem' }}>
                  {result.data.providerAvailable ? `Live Results (${result.data.provider})` : 'External Discovery Links Available'}
                </div>
                {result.data.fallbackOnly && (
                  <p style={{ fontSize: '0.85rem', color: '#475569' }}>
                    Live provider search is currently unavailable; use the verified external search link below to check live fares and availability.
                  </p>
                )}
                {result.data.externalSearchUrl && (
                  <a href={result.data.externalSearchUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#0F766E', fontWeight: 700 }}>
                    Open External Search <ExternalLink size={14} />
                  </a>
                )}
              </div>
            )}

            {(result.type === 'trains' || result.type === 'buses') && (
              <div>
                <div style={{ fontWeight: 700, marginBottom: '0.4rem' }}>
                  Estimated Range: {formatCostRange(result.data.estimatedMin, result.data.estimatedMax, result.data.currency)} ({result.data.distanceKm} km)
                </div>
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
