'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// The map half of a film's "where is it on" block. Loaded only in the browser
// (Leaflet needs a window) and only on film pages — see FilmShowtimes.

export interface FilmMapPin {
  key: string;
  name: string;
  lat: number;
  lng: number;
  /** What the pin says: the cinema's next session, "20:30". */
  label: string;
}

interface FilmMapProps {
  pins: FilmMapPin[];
  selected: string | null;
  onSelect: (key: string) => void;
  user: { lat: number; lng: number } | null;
  ariaLabel: string;
}

/** Plaza de Armas: where the map rests when there is nothing to frame. */
const SANTIAGO: L.LatLngTuple = [-33.4378, -70.6504];

// Built as elements, never as markup: the name and the time come from a
// third party's programme and must not be able to carry tags into the page.
function pinElement(pin: FilmMapPin, active: boolean): HTMLElement {
  const el = document.createElement('div');
  el.className = `film-pin${active ? ' film-pin-active' : ''}`;
  el.textContent = pin.label;
  el.title = pin.name;
  return el;
}

export default function FilmMap({ pins, selected, onSelect, user, ariaLabel }: FilmMapProps) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const userMarker = useRef<L.CircleMarker | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    if (!holder.current) return;
    const instance = L.map(holder.current, {
      center: SANTIAGO,
      zoom: 11,
      // A page that scrolls must keep scrolling when the pointer crosses the map.
      scrollWheelZoom: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    }).addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  // The day changed, or the reader's position arrived: redraw and reframe.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current.clear();
    for (const pin of pins) {
      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({ html: pinElement(pin, false), className: '', iconSize: [0, 0] }),
        title: pin.name,
        keyboard: true,
      }).addTo(instance);
      marker.on('click', () => select.current(pin.key));
      markers.current.set(pin.key, marker);
    }

    userMarker.current?.remove();
    userMarker.current = user
      ? L.circleMarker([user.lat, user.lng], {
          radius: 7,
          color: '#fff',
          weight: 2,
          fillColor: '#2563eb',
          fillOpacity: 1,
        }).addTo(instance)
      : null;

    const points: L.LatLngTuple[] = pins.map((pin) => [pin.lat, pin.lng]);
    if (user) points.push([user.lat, user.lng]);
    if (points.length === 1) instance.setView(points[0], 14);
    else if (points.length > 1) instance.fitBounds(L.latLngBounds(points), { padding: [36, 36] });
  }, [pins, user]);

  // The chosen cinema is the dark pin, on top, and in view.
  useEffect(() => {
    for (const pin of pins) {
      const marker = markers.current.get(pin.key);
      if (!marker) continue;
      const active = pin.key === selected;
      marker.setIcon(L.divIcon({ html: pinElement(pin, active), className: '', iconSize: [0, 0] }));
      marker.setZIndexOffset(active ? 1000 : 0);
      if (active && map.current && !map.current.getBounds().contains(marker.getLatLng())) {
        map.current.panTo(marker.getLatLng());
      }
    }
  }, [pins, selected]);

  return <div ref={holder} role="application" aria-label={ariaLabel} className="h-full w-full" />;
}
