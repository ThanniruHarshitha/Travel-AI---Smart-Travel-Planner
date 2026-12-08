import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation } from 'lucide-react';

// Custom colored SVG pin markers for Morning, Afternoon, Evening
const createCustomIcon = (slot) => {
  const color = 
    slot === 'Morning' ? '#FF6B00' :
    slot === 'Afternoon' ? '#0284C7' : '#8B5CF6';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="28" height="38">
      <path fill="${color}" stroke="#FFFFFF" stroke-width="1.5" d="M12 0C5.373 0 0 5.373 0 12c0 9 12 24 12 24s12-15 12-24c0-6.627-5.373-12-12-12z"/>
      <circle cx="12" cy="12" r="5" fill="#FFFFFF"/>
    </svg>
  `;

  return L.divIcon({
    html: svg,
    className: 'custom-leaflet-marker',
    iconSize: [28, 38],
    iconAnchor: [14, 38],
    popupAnchor: [0, -36]
  });
};

const ItineraryMap = ({ itinerary = [], activeDay = 1, destination = 'Goa', coordinates }) => {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Default center
    const defaultCenter = coordinates && coordinates.lat && coordinates.lng 
      ? [coordinates.lat, coordinates.lng] 
      : [15.2993, 74.1240];

    // Initialize Map if not already initialized
    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: defaultCenter,
        zoom: 12,
        scrollWheelZoom: false
      });

      // OpenStreetMap standard keyless tile layer
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
      }).addTo(map);

      markersLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Update markers whenever itinerary or activeDay changes
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current) return;

    markersLayerRef.current.clearLayers();

    const daysToRender = activeDay === 'all' 
      ? itinerary 
      : itinerary.filter((d) => d.day === Number(activeDay));

    const bounds = [];

    daysToRender.forEach((dayPlan) => {
      if (Array.isArray(dayPlan.activities)) {
        dayPlan.activities.forEach((act) => {
          const lat = Number(act?.coordinates?.lat);
          const lng = Number(act?.coordinates?.lng);
          const isValidCoord = Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
          if (isValidCoord) {
            const markerPos = [lat, lng];
            bounds.push(markerPos);

            const icon = createCustomIcon(act.time);
            const marker = L.marker(markerPos, { icon });

            const popupContent = `
              <div style="font-family: inherit; min-width: 180px; color: #0F172A; padding: 4px;">
                <div style="font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: #FF6B00; margin-bottom: 2px;">
                  Day ${dayPlan.day} • ${act.time}
                </div>
                <div style="font-size: 0.95rem; font-weight: 700; margin-bottom: 4px; color: #1E293B;">
                  ${act.title}
                </div>
                <div style="font-size: 0.8rem; color: #64748B; margin-bottom: 6px;">
                  📍 ${act.location || destination}
                </div>
                <div style="font-size: 0.8rem; font-weight: 600; color: #059669; margin-bottom: 4px;">
                  Est. Cost: ${act.estimatedCost || 'Free'}
                </div>
                ${act.tips ? `<div style="font-size: 0.75rem; color: #475569; font-style: italic; border-top: 1px solid #E2E8F0; padding-top: 4px;">💡 ${act.tips}</div>` : ''}
              </div>
            `;

            marker.bindPopup(popupContent);
            marker.addTo(markersLayerRef.current);
          }
        });
      }
    });

    if (bounds.length > 0) {
      mapInstanceRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    } else if (coordinates && coordinates.lat && coordinates.lng) {
      mapInstanceRef.current.setView([coordinates.lat, coordinates.lng], 12);
    }
  }, [itinerary, activeDay, coordinates, destination]);

  return (
    <div className="itinerary-map-card">
      <div className="itinerary-map-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Navigation size={18} color="#FF6B00" />
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
            Interactive Activity Map: {destination}
          </h3>
        </div>
        <div className="map-legend">
          <span className="legend-item"><span className="legend-dot morning"></span>Morning</span>
          <span className="legend-item"><span className="legend-dot afternoon"></span>Afternoon</span>
          <span className="legend-item"><span className="legend-dot evening"></span>Evening</span>
        </div>
      </div>
      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.6rem' }}>
        Note: Map pins show approximate locations around the destination center (not verified attraction addresses).
      </div>
      <div 
        ref={mapContainerRef} 
        style={{ width: '100%', height: '360px', borderRadius: '0.75rem', zIndex: 1 }}
      />
    </div>
  );
};

export default ItineraryMap;
