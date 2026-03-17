"use client";

import { useEffect, useState } from 'react';

// ─── Deterministic data (golden ratio — no hydration mismatch) ───────────────

const PHI = 1.6180339887;

const STARS = Array.from({ length: 90 }, (_, i) => ({
  id: i,
  x: (i * PHI * 100) % 100,
  y: (i * PHI * 55) % 58,
  size: (i % 3) * 0.6 + 0.4,
  dur: (i % 4) * 1.0 + 1.5,
  delay: (i % 7) * 0.5,
}));

const CONFETTI = Array.from({ length: 48 }, (_, i) => ({
  id: i,
  x: (i * PHI * 97) % 100,
  w: (i % 3) * 5 + 8,
  h: (i % 4) * 4 + 6,
  dur: (i % 4) * 1.5 + 6,
  delay: (i % 9) * 0.9,
  rot0: (i * 61) % 360,
  swing: i % 2 === 0 ? 65 : -65,
  color: ['#FFD700', '#006A4E', '#ff6b9d', '#60a5fa', '#f9fafb', '#f59e0b', '#34d399', '#a78bfa'][i % 8],
  round: i % 4 === 0, // some are circles
}));

const FW = Array.from({ length: 8 }, (_, i) => ({
  id: i,
  x: 4 + (i * PHI * 75) % 92,
  y: 3 + (i * PHI * 28) % 45,
  color: ['#FFD700', '#006A4E', '#ff6b9d', '#60a5fa', '#ffffff', '#f59e0b', '#34d399', '#a78bfa'][i],
  delay: i * 1.6,
}));

// Precomputed — rounded 4dp to prevent server/browser fp mismatch
const FW_ARMS = Array.from({ length: 14 }, (_, i) => {
  const a = (i * (360 / 14) * Math.PI) / 180;
  const r = 22 + (i % 4) * 16;
  return {
    x2: Math.round(Math.cos(a) * r * 10000) / 10000,
    y2: Math.round(Math.sin(a) * r * 10000) / 10000,
  };
});

// ─── Building window grids (deterministic) ───────────────────────────────────

const MAIN_WIN = Array.from({ length: 8 }, (_, f) =>
  Array.from({ length: 14 }, (_, c) => ({
    x: 384 + c * 46,
    y: 74 + f * 32,
    lit: ((f * 3 + c * 7) % 5) !== 0,                  // ~80% lit
    bright: (f * 2 + c) % 9 === 0,                      // a few extra bright
  }))
);

const LEFT_WIN = Array.from({ length: 5 }, (_, f) =>
  Array.from({ length: 4 }, (_, c) => ({
    x: 158 + c * 40,
    y: 158 + f * 32,
    lit: ((f * 2 + c * 5) % 4) !== 0,
  }))
);

const RIGHT_WIN = Array.from({ length: 5 }, (_, f) =>
  Array.from({ length: 4 }, (_, c) => ({
    x: 1068 + c * 40,
    y: 158 + f * 32,
    lit: ((f * 3 + c * 4) % 4) !== 0,
  }))
);

// ─── BUET ECE Building SVG ───────────────────────────────────────────────────

function BuildingSVG() {
  return (
    <svg
      viewBox="0 0 1400 360"
      preserveAspectRatio="xMidYMax meet"
      style={{ width: '100%', display: 'block', position: 'absolute', bottom: 0, left: 0 }}
    >
      <defs>
        <linearGradient id="wall-main" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1c3050" />
          <stop offset="100%" stopColor="#0e1e38" />
        </linearGradient>
        <linearGradient id="wall-wing" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#162540" />
          <stop offset="100%" stopColor="#0c1930" />
        </linearGradient>
        <linearGradient id="ground-strip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#071a0a" />
          <stop offset="100%" stopColor="#040e06" />
        </linearGradient>
        <filter id="wglow">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <radialGradient id="spot1" cx="50%" cy="0%" r="80%">
          <stop offset="0%" stopColor="rgba(255,180,0,.28)" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        <radialGradient id="spot2" cx="50%" cy="0%" r="70%">
          <stop offset="0%" stopColor="rgba(0,130,60,.2)" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
      </defs>

      {/* Campus ground & path */}
      <rect x="0" y="340" width="1400" height="20" fill="url(#ground-strip)" />
      <rect x="0" y="334" width="1400" height="8" fill="#08160a" />
      {/* Footpath */}
      <rect x="560" y="338" width="280" height="4" fill="#0d2210" rx="1" />

      {/* Campus trees — left cluster */}
      <rect x="40"  y="272" width="14" height="68" fill="#061510" />
      <ellipse cx="47"  cy="258" rx="34" ry="42" fill="#053818" />
      <ellipse cx="32"  cy="268" rx="24" ry="32" fill="#064e20" />
      <rect x="100" y="282" width="12" height="58" fill="#061510" />
      <ellipse cx="106" cy="270" rx="26" ry="34" fill="#064e20" />

      {/* Campus trees — right cluster */}
      <rect x="1346" y="272" width="14" height="68" fill="#061510" />
      <ellipse cx="1353" cy="258" rx="34" ry="42" fill="#053818" />
      <ellipse cx="1368" cy="268" rx="24" ry="32" fill="#064e20" />
      <rect x="1286" y="282" width="12" height="58" fill="#061510" />
      <ellipse cx="1292" cy="270" rx="26" ry="34" fill="#064e20" />

      {/* Campus lamp posts */}
      <line x1="200" y1="260" x2="200" y2="338" stroke="#0e2030" strokeWidth="3" />
      <ellipse cx="200" cy="258" rx="12" ry="5" fill="#ffa500" opacity="0.6" filter="url(#wglow)" />
      <line x1="1200" y1="260" x2="1200" y2="338" stroke="#0e2030" strokeWidth="3" />
      <ellipse cx="1200" cy="258" rx="12" ry="5" fill="#ffa500" opacity="0.6" filter="url(#wglow)" />

      {/* ── Left wing ────────────────────────────────────────────── */}
      <rect x="138" y="144" width="222" height="196" fill="url(#wall-wing)" />
      {/* roof + parapets */}
      <rect x="132" y="136" width="234" height="12" fill="#1e3555" />
      <rect x="136" y="122" width="44" height="18" fill="#1e3555" />
      <rect x="200" y="122" width="44" height="18" fill="#1e3555" />
      <rect x="264" y="122" width="44" height="18" fill="#1e3555" />
      {/* Horizontal banding lines */}
      <line x1="138" y1="178" x2="360" y2="178" stroke="#1a3050" strokeWidth="1" opacity="0.6" />
      <line x1="138" y1="210" x2="360" y2="210" stroke="#1a3050" strokeWidth="1" opacity="0.6" />
      <line x1="138" y1="242" x2="360" y2="242" stroke="#1a3050" strokeWidth="1" opacity="0.6" />
      <line x1="138" y1="274" x2="360" y2="274" stroke="#1a3050" strokeWidth="1" opacity="0.6" />

      {/* ── Right wing ───────────────────────────────────────────── */}
      <rect x="1040" y="144" width="222" height="196" fill="url(#wall-wing)" />
      <rect x="1034" y="136" width="234" height="12" fill="#1e3555" />
      <rect x="1038" y="122" width="44" height="18" fill="#1e3555" />
      <rect x="1102" y="122" width="44" height="18" fill="#1e3555" />
      <rect x="1166" y="122" width="44" height="18" fill="#1e3555" />
      <line x1="1040" y1="178" x2="1262" y2="178" stroke="#1a3050" strokeWidth="1" opacity="0.6" />
      <line x1="1040" y1="210" x2="1262" y2="210" stroke="#1a3050" strokeWidth="1" opacity="0.6" />
      <line x1="1040" y1="242" x2="1262" y2="242" stroke="#1a3050" strokeWidth="1" opacity="0.6" />
      <line x1="1040" y1="274" x2="1262" y2="274" stroke="#1a3050" strokeWidth="1" opacity="0.6" />

      {/* ── Main central block ───────────────────────────────────── */}
      <rect x="358" y="56" width="684" height="284" fill="url(#wall-main)" />
      {/* Roof slab + parapets */}
      <rect x="350" y="46" width="700" height="14" fill="#1e3a5c" />
      {[358, 418, 478, 780, 840, 900, 960].map((x, i) => (
        <rect key={i} x={x} y="28" width="48" height="22" fill="#1c3858" />
      ))}
      {/* Roof mechanical */}
      <rect x="620" y="10" width="90" height="38" rx="3" fill="#142d4a" />
      <rect x="730" y="16" width="58" height="28" rx="2" fill="#142d4a" />
      <rect x="654" y="4"  width="22" height="12" rx="1" fill="#142d4a" />
      {/* Horizontal floor banding */}
      {[88, 120, 152, 184, 216, 248, 280].map((y, i) => (
        <line key={i} x1="358" y1={y} x2="1042" y2={y} stroke="#1e3a5c" strokeWidth="1.2" opacity="0.55" />
      ))}
      {/* Vertical columns (structural) */}
      {[358, 452, 546, 700, 854, 948, 1042].map((x, i) => (
        <rect key={i} x={x} y="56" width="6" height="284" fill="#1e3a60" opacity="0.7" />
      ))}

      {/* ── Centre lobby protrusion ──────────────────────────────── */}
      <rect x="554" y="62" width="292" height="278" fill="#1d3858" />
      {/* Lobby facade lines */}
      <line x1="554" y1="100" x2="846" y2="100" stroke="#213d60" strokeWidth="1.5" opacity="0.7" />
      <line x1="554" y1="138" x2="846" y2="138" stroke="#213d60" strokeWidth="1.5" opacity="0.7" />

      {/* ── Entrance portico ─────────────────────────────────────── */}
      {/* Header beam */}
      <rect x="570" y="228" width="460" height="20" rx="2" fill="#264e78" />
      {/* Columns */}
      {[590, 648, 706, 764, 826, 884, 942, 1000].map((cx, i) => (
        <rect key={i} x={cx} y={248} width={14} height={92} rx="2" fill="#264e78" />
      ))}
      {/* Columns base */}
      <rect x="582" y="338" width="436" height="6" rx="1" fill="#1e3c5e" />
      {/* Steps */}
      <rect x="540" y="330" width="520" height="10" rx="1" fill="#14263e" />
      <rect x="515" y="336" width="570" height="6" rx="1" fill="#10203c" />

      {/* ── Department name board (lobby) ────────────────────────── */}
      <rect x="578" y="182" width="444" height="40" rx="4" fill="#003020" opacity="0.95" />
      <rect x="580" y="184" width="440" height="36" rx="3" fill="none" stroke="#006A4E" strokeWidth="1.5" opacity="0.7" />
      <text x="800" y="208" textAnchor="middle" fill="#FFD700"
        fontSize="14" fontFamily="'Georgia', serif" fontWeight="bold" letterSpacing="3.5">
        DEPT. OF ECE · BUET · DHAKA
      </text>

      {/* ── Bangladesh flag on pole ──────────────────────────────── */}
      <line x1="700" y1="-4" x2="700" y2="46" stroke="#1e3858" strokeWidth="3.5" />
      {/* Flag */}
      <rect x="703" y="-4" width="50" height="30" rx="1" fill="#006A4E" />
      <circle cx="726" cy="11" r="9" fill="#F42A41" />

      {/* ── Main window grid ─────────────────────────────────────── */}
      {MAIN_WIN.map((row, fi) =>
        row.map((w) => (
          <rect
            key={`m${fi}-${w.x}`}
            x={w.x} y={w.y} width={26} height={20} rx="2"
            fill={w.lit ? (w.bright ? '#ffdd33' : '#ffaa22') : '#08111e'}
            opacity={w.lit ? (w.bright ? 0.95 : 0.78) : 0.55}
            filter={w.lit ? 'url(#wglow)' : undefined}
          />
        ))
      )}

      {/* ── Left wing windows ────────────────────────────────────── */}
      {LEFT_WIN.map((row, fi) =>
        row.map((w) => (
          <rect
            key={`l${fi}-${w.x}`}
            x={w.x} y={w.y} width={22} height={18} rx="2"
            fill={w.lit ? '#ff9922' : '#08111e'}
            opacity={w.lit ? 0.72 : 0.5}
            filter={w.lit ? 'url(#wglow)' : undefined}
          />
        ))
      )}

      {/* ── Right wing windows ───────────────────────────────────── */}
      {RIGHT_WIN.map((row, fi) =>
        row.map((w) => (
          <rect
            key={`r${fi}-${w.x}`}
            x={w.x} y={w.y} width={22} height={18} rx="2"
            fill={w.lit ? '#ff9922' : '#08111e'}
            opacity={w.lit ? 0.72 : 0.5}
            filter={w.lit ? 'url(#wglow)' : undefined}
          />
        ))
      )}

      {/* Ground spotlights */}
      <ellipse cx="700" cy="342" rx="500" ry="28" fill="url(#spot1)" />
      <ellipse cx="700" cy="342" rx="280" ry="18" fill="url(#spot2)" />
    </svg>
  );
}

// ─── Firework burst ──────────────────────────────────────────────────────────

function Firework({ x, y, color, delay }: { x: number; y: number; color: string; delay: number }) {
  return (
    <div style={{
      position: 'absolute',
      left: `${x}%`, top: `${y}%`,
      transform: 'translate(-50%,-50%)',
      animation: `fw ${2.6 + (delay % 3) * 0.45}s ease-out ${delay}s infinite`,
      opacity: 0,
      pointerEvents: 'none',
    }}>
      <svg width="130" height="130" viewBox="-65 -65 130 130">
        {FW_ARMS.map((a, i) => (
          <line key={i} x1="0" y1="0" x2={a.x2} y2={a.y2}
            stroke={color} strokeWidth="2.4" strokeLinecap="round" opacity="0.9" />
        ))}
        <circle cx="0" cy="0" r="7" fill={color} />
        <circle cx="0" cy="0" r="20" fill="none" stroke={color} strokeWidth="1.2" opacity="0.4" />
      </svg>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Eid3Page() {
  const [vis, setVis] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVis(true), 150);
    return () => clearTimeout(t);
  }, []);

  return (
    <div style={{
      position: 'fixed', inset: 0, overflow: 'hidden',
      background:
        'linear-gradient(180deg,' +
        '#010b14 0%,' +
        '#040e1e 18%,' +
        '#071528 35%,' +
        '#0a1c34 55%,' +
        '#091e0e 78%,' +
        '#050e08 100%)',
      fontFamily: "'Georgia', serif",
      userSelect: 'none',
    }}>

      {/* ─── Keyframes ───────────────────────────────────────────────────────── */}
      <style>{`
        @keyframes twinkle   { 0%,100%{opacity:.6} 50%{opacity:.07} }
        @keyframes fw        { 0%{opacity:0;transform:translate(-50%,-50%) scale(.08)} 16%{opacity:1;transform:translate(-50%,-50%) scale(1)} 55%{opacity:.65;transform:translate(-50%,-50%) scale(1.35)} 100%{opacity:0;transform:translate(-50%,-50%) scale(1.7)} }
        @keyframes confetti  { 0%{transform:translateY(-60px) rotate(var(--r0)) translateX(0);opacity:1} 100%{transform:translateY(110vh) rotate(var(--r1)) translateX(var(--dx));opacity:.15} }
        @keyframes slide-left  { from{opacity:0;transform:translateX(-70px)} to{opacity:1;transform:translateX(0)} }
        @keyframes slide-right { from{opacity:0;transform:translateX(70px)}  to{opacity:1;transform:translateX(0)} }
        @keyframes zoom-rise   { from{opacity:0;transform:scale(.7) translateY(30px)} to{opacity:1;transform:scale(1) translateY(0)} }
        @keyframes fade-up     { from{opacity:0;transform:translateY(28px)} to{opacity:1;transform:translateY(0)} }
        @keyframes year-glow   { 0%,100%{text-shadow:0 0 30px rgba(255,215,0,.6),0 0 60px rgba(0,180,80,.3)} 50%{text-shadow:0 0 70px rgba(255,215,0,1),0 0 120px rgba(0,200,80,.6)} }
        @keyframes badge-pulse { 0%,100%{box-shadow:0 0 10px rgba(0,160,70,.4)} 50%{box-shadow:0 0 28px rgba(0,220,100,.9)} }
        @keyframes win-flicker { 0%,100%{opacity:.78} 94%{opacity:.78} 95%{opacity:.35} 96%{opacity:.78} }
        @keyframes green-pulse { 0%,100%{opacity:.9} 50%{opacity:1;filter:brightness(1.3)} }
      `}</style>

      {/* ─── Stars ───────────────────────────────────────────────────────────── */}
      {STARS.map(s => (
        <div key={s.id} style={{
          position: 'absolute',
          left: `${s.x}%`, top: `${s.y}%`,
          width: `${s.size * 3}px`, height: `${s.size * 3}px`,
          borderRadius: '50%', background: '#f8fafc',
          animation: `twinkle ${s.dur}s ${s.delay}s ease-in-out infinite`,
          opacity: Math.max(0.05, 0.65 - (s.y / 58) * 0.4),
        }} />
      ))}

      {/* ─── Fireworks ───────────────────────────────────────────────────────── */}
      {FW.map(f => <Firework key={f.id} {...f} />)}

      {/* ─── Main content ────────────────────────────────────────────────────── */}
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        paddingBottom: '30%',
        zIndex: 10,
        gap: 0,
      }}>

        {/* ── Arabic: عيد الفطر ── */}
        <div style={{
          fontSize: 'clamp(1.6rem, 4.5vw, 3.2rem)',
          fontWeight: 700,
          color: '#FFD700',
          textShadow: '0 0 20px rgba(255,215,0,.7), 0 2px 12px rgba(0,0,0,.6)',
          letterSpacing: '4px',
          direction: 'rtl',
          marginBottom: '4px',
          animation: `slide-right ${vis ? '0.9s' : '0s'} 0.1s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.6s 0.1s',
        }}>
          عيد الفطر
        </div>

        {/* ── EID UL FITR badge ── */}
        <div style={{
          display: 'inline-block',
          padding: '5px 22px 5px 22px',
          background: '#006A4E',
          borderRadius: '999px',
          marginBottom: '10px',
          animation: `slide-left ${vis ? '0.9s' : '0s'} 0.2s ease both, badge-pulse 3s ease-in-out infinite`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.6s 0.2s',
        }}>
          <span style={{
            fontSize: 'clamp(.7rem, 1.8vw, 1rem)',
            fontWeight: 900,
            color: '#ffffff',
            letterSpacing: '0.3em',
            textTransform: 'uppercase',
          }}>
            Eid ul Fitr
          </span>
        </div>

        {/* ── MUBARAK ── */}
        <div style={{
          fontSize: 'clamp(3.8rem, 11vw, 9rem)',
          fontWeight: 900,
          lineHeight: 1,
          color: '#ffffff',
          textShadow:
            '0 0 60px rgba(0,200,90,.5),' +
            '0 0 30px rgba(255,215,0,.4),' +
            '0 6px 20px rgba(0,0,0,.7)',
          letterSpacing: '-2px',
          textAlign: 'center',
          animation: `zoom-rise ${vis ? '1.1s' : '0s'} 0.15s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.7s 0.15s',
          margin: 0,
        }}>
          MUBARAK
        </div>

        {/* ── 2026 ── */}
        <div style={{
          fontSize: 'clamp(4rem, 14vw, 11rem)',
          fontWeight: 900,
          background: 'linear-gradient(135deg, #FFD700 0%, #ffffff 35%, #00cc66 65%, #FFD700 100%)',
          backgroundSize: '200% auto',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
          letterSpacing: '-4px',
          animation: `year-glow 3s ease-in-out infinite, zoom-rise ${vis ? '1.1s' : '0s'} 0.05s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.6s 0.05s',
          margin: 0,
          lineHeight: 0.92,
        }}>
          2026
        </div>

        {/* ── Divider ── */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '12px',
          margin: '16px 0 12px',
          maxWidth: '480px', width: '90%',
          animation: `fade-up ${vis ? '1s' : '0s'} 0.5s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.5s',
        }}>
          <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, transparent, rgba(0,180,70,.7))' }} />
          {/* BD flag mini */}
          <svg width="28" height="18" viewBox="0 0 28 18">
            <rect width="28" height="18" rx="2" fill="#006A4E" />
            <circle cx="13" cy="9" r="5.5" fill="#F42A41" />
          </svg>
          <div style={{ flex: 1, height: '1px', background: 'linear-gradient(270deg, transparent, rgba(255,215,0,.7))' }} />
        </div>

        {/* ── Blessing / from line ── */}
        <div style={{
          fontSize: 'clamp(.78rem, 1.7vw, 1rem)',
          color: 'rgba(255,255,255,.82)',
          textAlign: 'center',
          letterSpacing: '.07em',
          lineHeight: 1.7,
          fontStyle: 'italic',
          animation: `fade-up ${vis ? '1s' : '0s'} 0.65s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.65s',
        }}>
          May this Eid bring joy, peace and unity to all.<br />
          <span style={{ color: 'rgba(255,215,0,.9)', fontStyle: 'normal', fontSize: '.88em' }}>
            Taqabbalallahu Minna Wa Minkum
          </span>
        </div>

        {/* ── BUET ECE attribution badge ── */}
        <div style={{
          marginTop: '20px',
          padding: '7px 24px',
          background: 'rgba(0,40,20,.6)',
          border: '1px solid rgba(0,180,70,.45)',
          borderRadius: '999px',
          backdropFilter: 'blur(10px)',
          animation: `fade-up ${vis ? '1s' : '0s'} 0.85s ease both, badge-pulse 4s ease-in-out infinite`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.85s',
          display: 'flex', alignItems: 'center', gap: '10px',
        }}>
          <svg width="16" height="16" viewBox="0 0 16 16">
            <rect width="16" height="16" rx="2" fill="#006A4E" />
            <circle cx="7.5" cy="8" r="4" fill="#F42A41" />
          </svg>
          <span style={{ fontSize: '.68rem', letterSpacing: '.22em', textTransform: 'uppercase', color: 'rgba(255,255,255,.65)' }}>
            Dept. of ECE · BUET
          </span>
          <span style={{ color: 'rgba(0,200,80,.5)', fontSize: '.6rem' }}>·</span>
          <span style={{ fontSize: '.65rem', letterSpacing: '.15em', color: 'rgba(255,215,0,.55)' }}>
            ScholarGrid
          </span>
        </div>
      </div>

      {/* ─── Falling confetti ────────────────────────────────────────────────── */}
      {CONFETTI.map(c => (
        <div
          key={c.id}
          style={{
            position: 'absolute',
            left: `${c.x}%`,
            top: '-60px',
            ['--r0' as string]: `${c.rot0}deg`,
            ['--r1' as string]: `${c.rot0 + 400}deg`,
            ['--dx' as string]: `${c.swing}px`,
            animation: `confetti ${c.dur}s ${c.delay}s linear infinite`,
            pointerEvents: 'none',
            zIndex: 12,
          } as React.CSSProperties}
        >
          <div style={{
            width: `${c.w}px`,
            height: c.round ? `${c.w}px` : `${c.h}px`,
            borderRadius: c.round ? '50%' : '2px',
            background: c.color,
            boxShadow: `0 0 4px ${c.color}88`,
          }} />
        </div>
      ))}

      {/* ─── BUET ECE Building silhouette ────────────────────────────────────── */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        height: '42%',
        zIndex: 6,
        pointerEvents: 'none',
      }}>
        <BuildingSVG />
      </div>
    </div>
  );
}
