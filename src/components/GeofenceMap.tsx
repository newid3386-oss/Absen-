/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

interface GeofenceMapProps {
  schoolLat: number;
  schoolLng: number;
  schoolRadius: number;
  userLat?: number;
  userLng?: number;
}

export default function GeofenceMap({ schoolLat, schoolLng, schoolRadius, userLat, userLng }: GeofenceMapProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapRef.current, {
        center: [schoolLat || -6.1783, schoolLng || 106.6318],
        zoom: 16,
        zoomControl: true,
        attributionControl: false
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      const layerGroup = L.layerGroup().addTo(map);
      layerGroupRef.current = layerGroup;
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    // School Marker & Radius Circle
    const schoolLatLng: [number, number] = [schoolLat, schoolLng];
    
    // Custom School Icon
    const schoolIcon = L.divIcon({
      className: 'custom-school-marker',
      html: '<div style="background:#145c45; color:white; width:32px; height:32px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-weight:bold; box-shadow:0 4px 10px rgba(0,0,0,0.3); border:2px solid white;">🏫</div>',
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    L.marker(schoolLatLng, { icon: schoolIcon })
      .addTo(layerGroup)
      .bindPopup('<b>SD Negeri Tangerang 6</b><br>Titik Pusat Sekolah');

    L.circle(schoolLatLng, {
      radius: schoolRadius || 200,
      color: '#145c45',
      fillColor: '#145c45',
      fillOpacity: 0.15,
      weight: 2
    }).addTo(layerGroup);

    // User GPS Marker if available
    if (userLat && userLng) {
      const userLatLng: [number, number] = [userLat, userLng];
      const userIcon = L.divIcon({
        className: 'custom-user-marker',
        html: '<div style="background:#2563eb; color:white; width:28px; height:28px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-weight:bold; box-shadow:0 4px 10px rgba(0,0,0,0.3); border:2px solid white;">📍</div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      L.marker(userLatLng, { icon: userIcon })
        .addTo(layerGroup)
        .bindPopup('<b>Posisi Anda saat ini</b>');

      // Draw line between school and user
      L.polyline([schoolLatLng, userLatLng], {
        color: '#2563eb',
        dashArray: '5, 5',
        weight: 3
      }).addTo(layerGroup);

      map.setView(userLatLng, 17);
    } else {
      map.setView(schoolLatLng, 16);
    }

    setTimeout(() => {
      map.invalidateSize();
    }, 200);

  }, [schoolLat, schoolLng, schoolRadius, userLat, userLng]);

  return (
    <div className="w-full h-72 rounded-2xl overflow-hidden border border-gray-200 shadow-inner relative z-10">
      <div ref={mapRef} className="w-full h-full" />
    </div>
  );
}
