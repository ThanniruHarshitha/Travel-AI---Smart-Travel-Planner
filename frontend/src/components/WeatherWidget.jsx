import React, { useState, useEffect } from 'react';
import { CloudSun, Droplets, Wind, AlertCircle, Shirt } from 'lucide-react';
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

    if (destination) {
      loadWeather();
    }

    return () => {
      isMounted = false;
    };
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

  if (error || !weather) {
    return null;
  }

  return (
    <div className="weather-widget-card">
      <div className="weather-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <CloudSun size={24} color="#F59E0B" />
          <div>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>
              Weather & Travel Radar: {weather.destination || destination}
            </h4>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {weather.weatherType === 'forecast'
                ? '5-Day OpenWeatherMap Forecast'
                : weather.weatherType === 'current' || weather.source === 'live-api'
                ? 'Current Live Weather'
                : 'Estimated Seasonal Guidance'}
              {weather.coverageNote ? ` • ${weather.coverageNote}` : ''}
            </span>
          </div>
        </div>
        <div className="weather-temp-badge">
          {weather.temp}
        </div>
      </div>

      <div className="weather-grid">
        <div className="weather-pill">
          <CloudSun size={14} color="#38BDF8" />
          <span>{weather.condition}</span>
        </div>
        {weather.precipitation && (
          <div className="weather-pill">
            <Droplets size={14} color="#60A5FA" />
            <span>{weather.precipitation}</span>
          </div>
        )}
        {weather.humidity && (
          <div className="weather-pill">
            <Droplets size={14} color="#34D399" />
            <span>Humidity: {weather.humidity}</span>
          </div>
        )}
        {weather.wind && (
          <div className="weather-pill">
            <Wind size={14} color="#A78BFA" />
            <span>Wind: {weather.wind}</span>
          </div>
        )}
      </div>

      {weather.advisory && (
        <div className="weather-advisory-box">
          <AlertCircle size={15} color="#F59E0B" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span><strong>Travel Advisory:</strong> {weather.advisory}</span>
        </div>
      )}

      {Array.isArray(weather.clothing) && weather.clothing.length > 0 && (
        <div className="weather-clothing-row">
          <Shirt size={14} color="#FF6B00" style={{ flexShrink: 0, marginTop: '3px' }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Pack:</span>
            {weather.clothing.map((item, idx) => (
              <span key={idx} className="clothing-chip">{item}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default WeatherWidget;
