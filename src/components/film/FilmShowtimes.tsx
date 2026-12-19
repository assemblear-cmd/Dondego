'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import type { FilmCinema, FilmDay, FilmSession } from '@/lib/film';
import type { FilmMapPin } from './FilmMap';

// "Where is it on": a film's cinemas on a map, each with its sessions for the
// chosen day, every session a link to where that cinema sells it.
//
// It works for any film, from any source: the page hands over the film's rows
// already folded into day → cinema → sessions (lib/film.ts), and this only
// decides how to show them.

const FilmMap = dynamic(() => import('./FilmMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-ink/5" />,
});

export interface FilmShowtimesLabels {
  title: string;
  hint: string;
  nearMe: string;
  locating: string;
  locationFailed: string;
  directions: string;
  cinemaSite: string;
  /** "a {distance} km" */
  away: string;
  mapLabel: string;
  /** "{time} en {cinema}" — what a session link is called aloud. */
  sessionLabel: string;
}

export interface FilmShowtimesProps {
  /** Days with at least one session, each with the label its tab carries. */
  days: (FilmDay & { label: string })[];
  labels: FilmShowtimesLabels;
}

type Position = { lat: number; lng: number };

/** Great-circle distance in kilometres. */
function distanceKm(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_m, key) => values[key] ?? '');
}

/** Sessions under the copy they belong to: "2D DOB" → its times. */
function byFormat(sessions: FilmSession[]): [string, FilmSession[]][] {
  const groups = new Map<string, FilmSession[]>();
  for (const session of sessions) {
    const format = session.format ?? '';
    groups.set(format, [...(groups.get(format) ?? []), session]);
  }
  return [...groups.entries()];
}

function directionsUrl(cinema: FilmCinema): string {
  const destination =
    cinema.lat != null && cinema.lng != null
      ? `${cinema.lat},${cinema.lng}`
      : [cinema.name, cinema.address, cinema.comuna, 'Santiago'].filter(Boolean).join(', ');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export function FilmShowtimes({ days, labels }: FilmShowtimesProps) {
  const [dayIndex, setDayIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [user, setUser] = useState<Position | null>(null);
  const [locating, setLocating] = useState<'idle' | 'asking' | 'failed'>('idle');
  // The page is cached for a few minutes; the clock is the reader's own, read
  // after hydration, so a session that has since begun is not offered.
  const [now, setNow] = useState<number | null>(null);
  const cards = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const live = useMemo(() => {
    const cutoff = now == null ? -Infinity : now - 10 * 60_000;
    return days
      .map((day) => ({
        ...day,
        cinemas: day.cinemas
          .map((cinema) => ({ ...cinema, sessions: cinema.sessions.filter((s) => s.at >= cutoff) }))
          .filter((cinema) => cinema.sessions.length > 0),
      }))
      .filter((day) => day.cinemas.length > 0);
  }, [days, now]);

  const day = live[Math.min(dayIndex, live.length - 1)];

  const cinemas = useMemo(() => {
    const list = (day?.cinemas ?? []).map((cinema) => ({
      ...cinema,
      km:
        user && cinema.lat != null && cinema.lng != null
          ? distanceKm(user, { lat: cinema.lat, lng: cinema.lng })
          : null,
    }));
    // Nearest first once we know where the reader is; the sources' order until then.
    if (user) list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    return list;
  }, [day, user]);

  const pins = useMemo<FilmMapPin[]>(
    () =>
      cinemas
        .filter((cinema) => cinema.lat != null && cinema.lng != null)
        .map((cinema) => ({
          key: cinema.key,
          name: cinema.name,
          lat: cinema.lat as number,
          lng: cinema.lng as number,
          label: cinema.sessions[0].time,
        })),
    [cinemas]
  );

  if (!day) return null;

  function choose(key: string, scroll: boolean) {
    setSelected(key);
    if (scroll) cards.current.get(key)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function locate() {
    if (!('geolocation' in navigator)) return setLocating('failed');
    setLocating('asking');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUser({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocating('idle');
      },
      () => setLocating('failed'),
      { maximumAge: 5 * 60_000, timeout: 10_000 }
    );
  }

  return (
    <section aria-labelledby="film-showtimes-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="film-showtimes-title" className="text-xl font-bold text-ink">
          {labels.title}
        </h2>
        <button
          type="button"
          onClick={locate}
          disabled={locating === 'asking'}
          className="rounded-full border border-ink/15 px-3 py-1.5 text-sm font-semibold text-ink hover:border-coral hover:text-coral disabled:opacity-60"
        >
          <span aria-hidden>📍 </span>
          {locating === 'asking' ? labels.locating : labels.nearMe}
        </button>
      </div>
      {locating === 'failed' && (
        <p role="status" className="mb-3 text-sm text-muted">
          {labels.locationFailed}
        </p>
      )}

      <div role="tablist" aria-label={labels.title} className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {live.map((option, index) => (
          <button
            key={option.day}
            type="button"
            role="tab"
            aria-selected={option.day === day.day}
            onClick={() => {
              setDayIndex(index);
              setSelected(null);
            }}
            className={clsx(
              'shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold capitalize',
              option.day === day.day
                ? 'bg-coral text-white'
                : 'border border-ink/15 text-ink hover:border-coral hover:text-coral'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {pins.length > 0 && (
        <div className="relative z-0 mb-4 h-72 overflow-hidden rounded-xl border border-ink/10 sm:h-96">
          <FilmMap
            pins={pins}
            selected={selected}
            onSelect={(key) => choose(key, true)}
            user={user}
            ariaLabel={labels.mapLabel}
          />
        </div>
      )}

      <p className="mb-3 text-sm text-muted">{labels.hint}</p>

      <ul className="flex list-none flex-col gap-3 p-0">
        {cinemas.map((cinema) => (
          <li
            key={cinema.key}
            ref={(el) => {
              if (el) cards.current.set(cinema.key, el);
              else cards.current.delete(cinema.key);
            }}
            className={clsx(
              'scroll-mt-24 rounded-xl border bg-card p-4',
              cinema.key === selected ? 'border-coral ring-1 ring-coral' : 'border-ink/10'
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-ink">
                  {cinema.lat != null && cinema.lng != null ? (
                    <button
                      type="button"
                      onClick={() => choose(cinema.key, false)}
                      className="text-left hover:text-coral"
                    >
                      {cinema.name}
                    </button>
                  ) : (
                    cinema.name
                  )}
                </h3>
                <p className="text-sm text-muted">
                  {[cinema.address, cinema.comuna].filter(Boolean).join(' · ')}
                  {cinema.km != null && (
                    <span className="font-semibold text-body">
                      {cinema.address || cinema.comuna ? ' · ' : ''}
                      {fill(labels.away, {
                        distance: cinema.km < 10 ? cinema.km.toFixed(1) : String(Math.round(cinema.km)),
                      })}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 gap-3 text-sm font-semibold">
                <a
                  href={directionsUrl(cinema)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-coral no-underline hover:underline"
                >
                  {labels.directions}
                </a>
                {cinema.url && (
                  <a
                    href={cinema.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-coral no-underline hover:underline"
                  >
                    {labels.cinemaSite}
                  </a>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2">
              {byFormat(cinema.sessions).map(([format, sessions]) => (
                <div key={format} className="flex flex-wrap items-center gap-2">
                  {format && (
                    <span className="w-full text-xs font-semibold uppercase tracking-wide text-muted sm:w-28 sm:shrink-0">
                      {format}
                    </span>
                  )}
                  {sessions.map((session) =>
                    session.url ? (
                      <a
                        key={`${session.at}`}
                        href={session.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={fill(labels.sessionLabel, { time: session.time, cinema: cinema.name })}
                        className="rounded-lg border border-coral/40 px-3 py-1.5 text-sm font-bold tabular-nums text-coral no-underline hover:bg-coral hover:text-white"
                      >
                        {session.time}
                      </a>
                    ) : (
                      <span
                        key={`${session.at}`}
                        className="rounded-lg border border-ink/15 px-3 py-1.5 text-sm font-bold tabular-nums text-ink"
                      >
                        {session.time}
                      </span>
                    )
                  )}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
