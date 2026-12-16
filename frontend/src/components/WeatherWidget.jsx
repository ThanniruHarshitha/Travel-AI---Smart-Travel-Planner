import React, { useState, useEffect } from 'react';
import { CloudSun, Droplets, Wind, AlertCircle, Thermometer, Calendar } from 'lucide-react';
import { fetchWeatherAPI } from '../services/api';

const WeatherWidget = ({ destination = 'Goa', initialData = null }) => {
  const [weather, setWeather] = useState(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (initialData) {
      setWeather(initialData);
      setLoading(false);
      return;
    }

    let isMounted = true;
    const loadWeather = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchWeatherAPI(destination);
        if (isMounted) setWeather(data);
      } catch (err) {
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    if (destination) loadWeather();
    return () => { isMounted = false; };
  }, [destination, initialData]);

  if (loading) {
    return (
      <div className="weather-widget-card" style={{ opacity: 0.7 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div className="spinner-small"></div>
          <span>Loading destination weather radar...</span>
        </div>
      </div>
    );
  }

  if (error || !weather) return null;

  const cw = weather.currentWeather || null;
  const tripDays = Array.isArray(weather.tripWeather) ? weather.tripWeather : [];

  return (
    <div className="weather-widget-card">
      {/* Section A: Current Destination Weather */}
      <div className="weather-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          {cw?.icon ? (
            <img
              src={`https://openweathermap.org/img/wn/${cw.icon}@2x.png`}
              alt={cw.condition || 'Weather'}
              style={{ width: 38, height: 38 }}
            />
          ) : (
            <CloudSun size={24} color="#F59E0B" />
          )}
          <div>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>
              Current Weather: {weather.destination || destination}
            </h4>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {cw
                ? `Current Destination Weather (not necessarily trip weather) • Updated ${new Date(cw.observationTimestamp || weather.retrievedAt).toLocaleString()}`
                : weather.weatherType === 'forecast'
                ? '5-Day OpenWeatherMap Forecast'
                : 'Estimated Seasonal Guidance'}
            </span>
          </div>
        </div>
        <div className="weather-temp-badge">
          {cw?.temp !== null && cw?.temp !== undefined ? `${cw.temp}°C` : (weather.temp || 'N/A')}
        </div>
      </div>

      <div className="weather-grid">
        <div className="weather-pill">
          <CloudSun size={14} color="#38BDF8" />
          <span>{cw?.condition || weather.condition || 'Unavailable'}</span>
        </div>
        {cw?.feelsLike !== null && cw?.feelsLike !== undefined && (
          <div className="weather-pill">
            <Thermometer size={14} color="#F59E0B" />
            <span>Feels like: {cw.feelsLike}°C</span>
          </div>
        )}
        {(cw?.humidity !== null && cw?.humidity !== undefined ? `${cw.humidity}%` : weather.humidity) && (
          <div className="weather-pill">
            <Droplets size={14} color="#34D399" />
            <span>Humidity: {cw?.humidity !== null && cw?.humidity !== undefined ? `${cw.humidity}%` : weather.humidity}</span>
          </div>
        )}
        {(cw?.windSpeed !== null && cw?.windSpeed !== undefined ? `${cw.windSpeed} km/h` : weather.wind) && (
          <div className="weather-pill">
            <Wind size={14} color="#A78BFA" />
            <span>Wind: {cw?.windSpeed !== null && cw?.windSpeed !== undefined ? `${cw.windSpeed} km/h` : weather.wind}</span>
          </div>
        )}
      </div>

      {/* Section B: Weather During Your Trip (Day-Wise or Mode Guidance) */}
      {tripDays.length === 0 && (weather.weatherType === 'undecided' || weather.weatherType === 'seasonal-month') && (
        <div style={{ marginTop: '0.9rem', paddingTop: '0.8rem', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.35rem', fontWeight: 600 }}>
            <Calendar size={15} color="#38BDF8" />
            <span>
              {weather.weatherType === 'seasonal-month'
                ? `Seasonal Climate Guidance (${weather.travelMonth || 'Selected Month'})`
                : 'Trip Weather Guidance'}
            </span>
          </div>
          {weather.weatherType === 'seasonal-month' && weather.seasonalSummary && (
            <div style={{ marginBottom: '0.3rem' }}>
              Typical Conditions: <strong>{weather.seasonalSummary.temp}</strong> • {weather.seasonalSummary.condition}
            </div>
          )}
          <div style={{ color: 'var(--text-muted)' }}>{weather.coverageNote}</div>
        </div>
      )}
      {tripDays.length > 0 && (
        <div style={{ marginTop: '0.9rem', paddingTop: '0.8rem', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.55rem', fontSize: '0.85rem', fontWeight: 600 }}>
            <Calendar size={15} color="#38BDF8" />
            <span>Weather During Your Trip ({tripDays.length} {tripDays.length === 1 ? 'Day' : 'Days'})</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.55rem' }}>
            {tripDays.map((d) => (
              <div
                key={d.day}
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '8px',
                  padding: '0.55rem 0.65rem',
                  fontSize: '0.78rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <strong>Day {d.day}</strong>
                  <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>{d.date}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.2rem' }}>
                  {d.icon && (
                    <img
                      src={`https://openweathermap.org/img/wn/${d.icon}.png`}
                      alt={d.condition || ''}
                      style={{ width: 24, height: 24 }}
                    />
                  )}
                  <span style={{ fontWeight: 600 }}>
                    {d.minTemp !== null && d.maxTemp !== null ? `${d.minTemp}°–${d.maxTemp}°C` : 'N/A'}
                  </span>
                </div>
                <div style={{ color: '#475569', fontWeight: 500, marginBottom: '0.2rem' }}>{d.condition || 'Unavailable'}</div>
                {d.pop !== null && d.pop !== undefined && (
                  <div style={{ color: '#0369A1', fontSize: '0.72rem', fontWeight: 500 }}>Precip: {d.pop}%</div>
                )}
                <div style={{ marginTop: '0.25rem', fontSize: '0.68rem', fontWeight: 600, color: d.dataClassification === 'forecast' ? '#0F766E' : '#B45309' }}>
                  {d.dataClassification === 'forecast'
                    ? (d.isPartial ? 'Partial Forecast' : 'Forecast')
                    : d.dataClassification === 'seasonal_estimate'
                    ? 'Seasonal Estimate'
                    : 'Unavailable'}
                </div>
              </div>
            ))}
          </div>
          {weather.coverageNote && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.73rem', color: 'var(--text-muted)' }}>
              {weather.coverageNote}
            </div>
          )}
        </div>
      )}

      {weather.advisory && (
        <div className="weather-advisory">
          <AlertCircle size={14} color="#F59E0B" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{weather.advisory}</span>
        </div>
      )}
    </div>
  );
};

export default WeatherWidget;
