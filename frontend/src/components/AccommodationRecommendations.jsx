import React, { useState } from 'react';
import { BedDouble, MapPin, ExternalLink, Search, Info, Loader2, Building2, Star } from 'lucide-react';
import { searchHotelsAPI } from '../services/api';
import { formatCurrency, isValidFiniteNumber, getCurrencyCode } from '../utils/budgetFormatters';

const DEFAULT_DISCLAIMER =
  'Advisory stay guidance only. Verify live room rates, taxes, availability, and cancellation policies before booking.';

const AccommodationRecommendations = ({
  recommendations = null,
  destination = '',
  country = 'India',
  planType = 'strict',
  preferredTier = 'moderate',
  estimatedCost = null,
  travelerCount = 1,
  duration = 3,
  currency = 'INR',
  dateMode = null,
  startDate = null,
  endDate = null,
  token = null
}) => {
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState(null);
  const [liveResult, setLiveResult] = useState(null);
  const [manualCheckIn, setManualCheckIn] = useState(startDate || '');
  const [manualCheckOut, setManualCheckOut] = useState(endDate || '');
  const [showDatePicker, setShowDatePicker] = useState(false);

  const curr = recommendations?.currency || getCurrencyCode(estimatedCost, currency);
  const effectiveStay = recommendations?.totalAccommodationBudget ?? estimatedCost?.components?.stay ?? null;
  const count = recommendations?.travelerCount || Math.max(parseInt(travelerCount, 10) || 1, 1);
  const dur = Math.max(parseInt(duration, 10) || 1, 1);
  const roomCount = recommendations?.roomCount || Math.max(Math.ceil(count / 2), 1);
  const nightCount = recommendations?.nightCount || Math.max(dur - 1, 1);
  const perRoomPerNight =
    recommendations?.budgetPerRoomPerNight ??
    (isValidFiniteNumber(effectiveStay) ? Math.round(effectiveStay / (roomCount * nightCount)) : null);
  const totalNightly =
    recommendations?.totalNightlyBudget ??
    (isValidFiniteNumber(effectiveStay) ? Math.round(effectiveStay / nightCount) : null);

  const effectiveStayTier =
    recommendations?.effectiveStayTier ||
    estimatedCost?.effectiveChoices?.stay ||
    preferredTier ||
    'moderate';
  const effectiveStayLabel =
    recommendations?.effectiveStayLabel ||
    `${String(effectiveStayTier).charAt(0).toUpperCase() + String(effectiveStayTier).slice(1)} Stay`;
  const isIndia = String(country || 'India').trim().toLowerCase() === 'india';
  const fallbackTypeLabel =
    effectiveStayTier === 'budget'
      ? isIndia
        ? 'Budget Homestays, Guest Houses & Hostels'
        : 'Budget Hostels, Guesthouses & 2-Star Stays'
      : effectiveStayTier === 'luxury'
      ? isIndia
        ? '5-Star Resorts, Heritage Palaces & Luxury Stays'
        : '5-Star Luxury Hotels & Boutique Resorts'
      : isIndia
      ? '3-Star Boutique Hotels & Comfortable Heritage Stays'
      : '3–4 Star Boutique & Mid-Range Hotels';

  const accommodationType = recommendations?.accommodationType || fallbackTypeLabel;
  const suggestedAreas = Array.isArray(recommendations?.suggestedAreas)
    ? recommendations.suggestedAreas.slice(0, 3)
    : [];

  const destQuery = encodeURIComponent(String(destination || '').trim());
  const defaultDiscoveryLinks = [
    {
      label: 'Google Hotels',
      url: `https://www.google.com/travel/hotels?q=${destQuery}${
        dateMode === 'exact' && startDate && endDate && endDate > startDate
          ? `&checkin=${encodeURIComponent(startDate)}&checkout=${encodeURIComponent(endDate)}`
          : ''
      }&adults=${count}&curr=${curr}`
    },
    {
      label: 'Booking.com',
      url: `https://www.booking.com/searchresults.html?ss=${destQuery}${
        dateMode === 'exact' && startDate && endDate && endDate > startDate
          ? `&checkin=${encodeURIComponent(startDate)}&checkout=${encodeURIComponent(endDate)}`
          : ''
      }&group_adults=${count}&no_rooms=${roomCount}`
    },
    ...(isIndia
      ? [
          {
            label: 'MakeMyTrip',
            url: `https://www.makemytrip.com/hotels/hotel-listing/?city=${destQuery}`
          }
        ]
      : [])
  ];
  const rawLinks = recommendations?.discoveryLinks;
  const discoveryLinks = Array.isArray(rawLinks) && rawLinks.length > 0
    ? rawLinks
    : rawLinks && typeof rawLinks === 'object'
    ? [
        rawLinks.googleHotels ? { label: 'Google Hotels', url: rawLinks.googleHotels } : null,
        rawLinks.bookingCom ? { label: 'Booking.com', url: rawLinks.bookingCom } : null,
        isIndia && rawLinks.makeMyTrip ? { label: 'MakeMyTrip', url: rawLinks.makeMyTrip } : null
      ].filter(Boolean)
    : defaultDiscoveryLinks;

  const hasExactValidDates = Boolean(
    dateMode === 'exact' &&
      startDate &&
      endDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
      /^\d{4}-\d{2}-\d{2}$/.test(endDate) &&
      endDate > startDate
  );

  const handleLiveHotelSearch = async (overrideCheckIn = null, overrideCheckOut = null) => {
    const checkIn = overrideCheckIn || (hasExactValidDates ? startDate : manualCheckIn);
    const checkOut = overrideCheckOut || (hasExactValidDates ? endDate : manualCheckOut);

    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setShowDatePicker(true);
      setLiveError('Select valid check-in and check-out dates (check-out after check-in) to query live hotel listings.');
      return;
    }

    setLiveLoading(true);
    setLiveError(null);
    try {
      const data = await searchHotelsAPI(
        {
          destination: destination || recommendations?.destination,
          checkInDate: checkIn,
          checkOutDate: checkOut,
          adults: Math.min(Math.max(count, 1), 9),
          children: 0,
          rooms: Math.min(Math.max(roomCount, 1), 8),
          currency: curr
        },
        token
      );
      setLiveResult(data);
    } catch (err) {
      setLiveError(err.message || 'Unable to fetch live hotel listings right now.');
    } finally {
      setLiveLoading(false);
    }
  };

  if (!destination && !recommendations) return null;

  return (
    <div
      id="accommodation-recommendations-panel"
      style={{
        background: '#FFFFFF',
        border: '1px solid #CBD5E1',
        borderRadius: '16px',
        padding: '1.25rem',
        marginBottom: '1.5rem',
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.04)'
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '0.75rem',
          marginBottom: '1rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: '#ECFDF5',
              color: '#0F766E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <BedDouble size={20} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0F172A' }}>
              Budget-Aware Accommodation Guidance
            </h3>
            <div style={{ fontSize: '0.82rem', color: '#475569' }}>
              Derived from your {planType === 'enhanced' ? 'enhanced' : 'primary'} stay allocation for{' '}
              <strong>{destination || recommendations?.destination}</strong>
            </div>
          </div>
        </div>

        <span
          style={{
            background: planType === 'enhanced' ? '#FEF3C7' : '#ECFDF5',
            color: planType === 'enhanced' ? '#92400E' : '#0F766E',
            border: `1px solid ${planType === 'enhanced' ? '#FDE68A' : '#A7F3D0'}`,
            borderRadius: '999px',
            padding: '0.28rem 0.75rem',
            fontSize: '0.78rem',
            fontWeight: 700
          }}
        >
          {effectiveStayLabel}
        </span>
      </div>

      {/* Authoritative Stay Budget Metrics */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: '0.75rem',
          marginBottom: '0.9rem'
        }}
      >
        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.74rem', color: '#64748B', fontWeight: 600 }}>Recommended Category</div>
          <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0F172A', marginTop: '0.2rem' }}>
            {accommodationType}
          </div>
        </div>

        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.74rem', color: '#64748B', fontWeight: 600 }}>Rooms & Nights</div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0F172A', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
            {roomCount} {roomCount === 1 ? 'room' : 'rooms'} • {nightCount} {nightCount === 1 ? 'night' : 'nights'}
          </div>
          {dur === 1 && (
            <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '0.15rem' }}>
              1-day trip uses 1-night reference rate
            </div>
          )}
        </div>

        <div style={{ background: '#F0FDFA', border: '1px solid #99F6E4', borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.74rem', color: '#0F766E', fontWeight: 600 }}>Target / Room / Night</div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0F766E', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
            {isValidFiniteNumber(perRoomPerNight) ? formatCurrency(perRoomPerNight, curr) : 'Unavailable'}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#475569', fontVariantNumeric: 'tabular-nums' }}>
            Combined nightly: {isValidFiniteNumber(totalNightly) ? formatCurrency(totalNightly, curr) : 'Unavailable'}
          </div>
        </div>

        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '12px', padding: '0.75rem' }}>
          <div style={{ fontSize: '0.74rem', color: '#64748B', fontWeight: 600 }}>Total Stay Allocation</div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0F172A', marginTop: '0.2rem', fontVariantNumeric: 'tabular-nums' }}>
            {isValidFiniteNumber(effectiveStay) ? formatCurrency(effectiveStay, curr) : 'Unavailable'}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 600 }}>
            Included in estimated budget
          </div>
        </div>
      </div>

      {/* Suggested Areas / Stay Strategies */}
      {suggestedAreas.length > 0 && (
        <div style={{ marginBottom: '0.95rem' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
            Suggested Neighborhoods & Stay Strategies
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.7rem'
            }}
          >
            {suggestedAreas.map((area, idx) => (
              <div
                key={`${area.areaName}-${idx}`}
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '12px',
                  padding: '0.75rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.88rem', color: '#0F172A' }}>
                  <MapPin size={14} color="#0F766E" />
                  <span>{area.areaName}</span>
                </div>
                <p style={{ margin: '0.35rem 0', fontSize: '0.8rem', color: '#334155', lineHeight: 1.45 }}>
                  {area.suitability || area.suitabilityReason}
                </p>
                {Array.isArray(area.advantages) && area.advantages.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.3rem' }}>
                    {area.advantages.map((adv, aIdx) => (
                      <span
                        key={aIdx}
                        style={{
                          fontSize: '0.71rem',
                          color: '#0F766E',
                          background: '#ECFDF5',
                          border: '1px solid #A7F3D0',
                          borderRadius: '999px',
                          padding: '0.12rem 0.5rem',
                          fontWeight: 600
                        }}
                      >
                        {adv}
                      </span>
                    ))}
                  </div>
                )}
                {area.transitNote && (
                  <div style={{ fontSize: '0.75rem', color: '#64748B', marginTop: '0.25rem' }}>
                    <strong>Access:</strong> {area.transitNote}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* External Discovery Links & Optional Live Search */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid #E2E8F0'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>
            Explore live availability:
          </span>
          {discoveryLinks.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.78rem',
                fontWeight: 600,
                color: '#0F766E',
                background: '#F0FDFA',
                border: '1px solid #99F6E4',
                borderRadius: '8px',
                padding: '0.3rem 0.65rem',
                textDecoration: 'none'
              }}
            >
              <span>{link.label}</span>
              <ExternalLink size={12} />
            </a>
          ))}
        </div>

        {token && (
          <button
            type="button"
            onClick={() => {
              if (!hasExactValidDates && !showDatePicker) {
                setShowDatePicker(true);
                return;
              }
              handleLiveHotelSearch();
            }}
            disabled={liveLoading}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: '#0F766E',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '0.42rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: liveLoading ? 'not-allowed' : 'pointer',
              opacity: liveLoading ? 0.7 : 1
            }}
          >
            {liveLoading ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
            <span>{liveLoading ? 'Searching Hotels...' : 'Search Live Hotels'}</span>
          </button>
        )}
      </div>

      {/* Optional inline date inputs when trip has non-exact dates */}
      {showDatePicker && !hasExactValidDates && token && (
        <div
          style={{
            marginTop: '0.75rem',
            padding: '0.75rem',
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: '10px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: '0.65rem'
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '0.2rem' }}>
              Check-in Date
            </label>
            <input
              type="date"
              value={manualCheckIn}
              onChange={(e) => setManualCheckIn(e.target.value)}
              style={{ padding: '0.35rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '0.2rem' }}>
              Check-out Date
            </label>
            <input
              type="date"
              value={manualCheckOut}
              onChange={(e) => setManualCheckOut(e.target.value)}
              style={{ padding: '0.35rem 0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem' }}
            />
          </div>
          <button
            type="button"
            onClick={() => handleLiveHotelSearch(manualCheckIn, manualCheckOut)}
            disabled={liveLoading}
            style={{
              background: '#0F766E',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '0.42rem 0.85rem',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Run Live Check
          </button>
        </div>
      )}

      {/* Live Hotel Search Feedback / Results */}
      {liveError && (
        <div style={{ marginTop: '0.7rem', fontSize: '0.8rem', color: '#B45309', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '0.55rem 0.75rem' }}>
          {liveError}
        </div>
      )}

      {liveResult && (
        <div style={{ marginTop: '0.75rem' }}>
          {liveResult.fallbackOnly || !liveResult.providerAvailable ? (
            <div style={{ fontSize: '0.8rem', color: '#475569', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '0.6rem 0.75rem' }}>
              {liveResult.message}{' '}
              {liveResult.externalSearchUrl && (
                <a href={liveResult.externalSearchUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#0F766E', fontWeight: 600 }}>
                  Open Google Hotels →
                </a>
              )}
            </div>
          ) : Array.isArray(liveResult.properties) && liveResult.properties.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem' }}>
              {liveResult.properties.slice(0, 5).map((prop, idx) => (
                <div key={idx} style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.65rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, fontSize: '0.84rem', color: '#0F172A' }}>
                    <Building2 size={14} color="#0F766E" />
                    <span>{prop.name}</span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '0.2rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    {prop.overall_rating && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                        <Star size={12} color="#D97706" /> {prop.overall_rating}
                      </span>
                    )}
                    {prop.rate_per_night?.lowest && (
                      <span style={{ fontWeight: 700, color: '#0F766E' }}>{prop.rate_per_night.lowest}/night</span>
                    )}
                  </div>
                  {prop.link && (
                    <a href={prop.link} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: '0.3rem', fontSize: '0.75rem', color: '#0F766E', fontWeight: 600 }}>
                      View Listing →
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.8rem', color: '#475569' }}>
              No live hotel properties returned for these dates. Try the external discovery links above.
            </div>
          )}
        </div>
      )}

      {/* Disclaimer */}
      <div
        style={{
          marginTop: '0.75rem',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.45rem',
          fontSize: '0.76rem',
          color: '#64748B'
        }}
      >
        <Info size={14} style={{ flexShrink: 0, marginTop: '2px', color: '#0F766E' }} />
        <span>
          {dateMode !== 'exact'
            ? 'Travel dates are not finalized, so discovery links open general availability without assumed check-in/check-out dates. '
            : ''}
          {DEFAULT_DISCLAIMER}
        </span>
      </div>
    </div>
  );
};

export default AccommodationRecommendations;
