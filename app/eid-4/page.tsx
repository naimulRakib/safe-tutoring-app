"use client";

import { useState, useEffect } from 'react';

// ─── Deterministic data (golden ratio — no hydration mismatch) ──────────────

const PHI = 1.6180339887;

const CONFETTI = Array.from({ length: 45 }, (_, i) => ({
  id: i,
  x: (i * PHI * 100) % 100,
  y: -10 - (i % 3) * 15,
  size: (i % 4) * 8 + 6,
  color: ['#00a651', '#ffd700', '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4'][i % 6],
  dur: (i % 4) * 1.5 + 4,
  delay: (i % 8) * 0.3,
  rotate: (i * 47) % 360,
  swing: (i % 2 === 0) ? 40 : -40,
}));

const BALLOONS = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  x: 8 + (i * PHI * 84) % 84,
  y: 15 + (i * PHI * 25) % 30,
  size: (i % 3) * 15 + 35,
  color: ['#ff6b6b', '#4ecdc4', '#45b7d1', '#ffd700', '#ff9ff3', '#54a0ff'][i % 6],
  dur: (i % 3) * 1.2 + 3,
  delay: i * 0.4,
}));

const SPARKLES = Array.from({ length: 25 }, (_, i) => ({
  id: i,
  x: (i * PHI * 100) % 100,
  y: (i * PHI * 60) % 100,
  size: (i % 3) * 2 + 1,
  dur: (i % 4) * 0.8 + 1.5,
  delay: (i % 6) * 0.4,
}));

// ─── Campus Building SVG ─────────────────────────────────────────────────────

function CampusBuilding() {
  return (
    <svg
      viewBox="0 0 1400 400"
      preserveAspectRatio="xMidYMax meet"
      style={{ width: '100%', display: 'block', position: 'absolute', bottom: 0, left: 0 }}
    >
      <defs>
        <linearGradient id="building" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="50%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
        <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <radialGradient id="window" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#f59e0b" />
        </radialGradient>
      </defs>

      {/* Ground */}
      <rect x="0" y="350" width="1400" height="50" fill="#16a34a" />

      {/* Campus quad walkway */}
      <ellipse cx="700" cy="350" rx="300" ry="30" fill="#6b7280" opacity="0.7" />

      {/* Left building wing */}
      <rect x="50" y="200" width="200" height="150" fill="url(#building)" />
      <polygon points="50,200 150,150 250,200" fill="url(#roof)" />
      {/* Windows */}
      {[0,1,2,3].map(i => (
        <g key={i}>
          <rect x={80 + i*40} y="220" width="25" height="35" fill="url(#window)" rx="3" />
          <rect x={80 + i*40} y="270" width="25" height="35" fill="url(#window)" rx="3" />
        </g>
      ))}

      {/* Main central building */}
      <rect x="300" y="120" width="250" height="230" fill="url(#building)" />
      <polygon points="300,120 425,70 550,120" fill="url(#roof)" />
      {/* Clock tower */}
      <rect x="410" y="70" width="30" height="50" fill="url(#building)" />
      <polygon points="410,70 425,50 440,70" fill="url(#roof)" />
      {/* Main entrance */}
      <rect x="385" y="300" width="80" height="50" fill="#374151" rx="5" />
      <rect x="400" y="310" width="50" height="40" fill="url(#window)" rx="3" />
      {/* Windows grid */}
      {[0,1,2,3,4].map(row =>
        [0,1,2,3,4].map(col => {
          const windowId = row * 5 + col;
          const isLit = (windowId * PHI * 100) % 100 > 25; // 75% lit deterministically
          return (
            <rect
              key={`${row}-${col}`}
              x={320 + col*40}
              y={140 + row*35}
              width="25"
              height="25"
              fill={isLit ? "url(#window)" : "#374151"}
              rx="2"
            />
          );
        })
      )}

      {/* Right building wing */}
      <rect x="600" y="180" width="180" height="170" fill="url(#building)" />
      <polygon points="600,180 690,130 780,180" fill="url(#roof)" />
      {/* Windows */}
      {[0,1,2].map(i => (
        <g key={i}>
          <rect x={630 + i*45} y="200" width="25" height="35" fill="url(#window)" rx="3" />
          <rect x={630 + i*45} y="250" width="25" height="35" fill="url(#window)" rx="3" />
          <rect x={630 + i*45} y="300" width="25" height="35" fill="url(#window)" rx="3" />
        </g>
      ))}

      {/* ECE Department sign */}
      <rect x="320" y="90" width="210" height="25" fill="#1f2937" rx="3" />
      <text x="425" y="107" textAnchor="middle" fill="#fbbf24" fontSize="14" fontFamily="Arial" fontWeight="bold">
        ELECTRONICS & COMMUNICATION
      </text>

      {/* Campus trees */}
      <circle cx="100" cy="320" r="25" fill="#16a34a" />
      <rect x="95" y="320" width="10" height="30" fill="#92400e" />

      <circle cx="800" cy="315" r="30" fill="#16a34a" />
      <rect x="795" y="315" width="10" height="35" fill="#92400e" />

      <circle cx="1200" cy="325" r="20" fill="#16a34a" />
      <rect x="1195" y="325" width="10" height="25" fill="#92400e" />

      {/* Bangladesh flag on flagpole */}
      <line x1="900" y1="100" x2="900" y2="300" stroke="#6b7280" strokeWidth="3" />
      <rect x="905" y="100" width="60" height="40" fill="#00a651" />
      <circle cx="925" cy="120" r="12" fill="#dc2626" />
    </svg>
  );
}

// ─── Student Groups (celebrating silhouettes) ───────────────────────────────

function StudentGroup({ x, size, celebrating }: { x: number; size: number; celebrating?: boolean }) {
  const scale = size / 100;
  return (
    <div style={{
      position: 'absolute',
      left: `${x}%`,
      bottom: `15%`,
      transform: `scale(${scale})`,
      transformOrigin: 'bottom center',
      animation: celebrating ? 'celebrate 2s ease-in-out infinite' : 'none',
    }}>
      <svg width="120" height="80" viewBox="0 0 120 80">
        {/* Student 1 - arms raised */}
        <ellipse cx="20" cy="15" rx="8" ry="11" fill="#fbbf24" />
        <rect x="12" y="25" width="16" height="35" rx="8" fill="#3b82f6" />
        <circle cx="20" cy="12" r="6" fill="#f59e0b" />
        <line x1="12" y1="30" x2="5" y2="20" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
        <line x1="28" y1="30" x2="35" y2="20" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />

        {/* Student 2 - jumping */}
        <ellipse cx="50" cy="20" rx="8" ry="11" fill="#ec4899" />
        <rect x="42" y="30" width="16" height="30" rx="8" fill="#10b981" />
        <circle cx="50" cy="17" r="6" fill="#f59e0b" />
        <line x1="42" y1="35" x2="38" y2="25" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
        <line x1="58" y1="35" x2="62" y2="25" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />

        {/* Student 3 - waving */}
        <ellipse cx="80" cy="18" rx="8" ry="11" fill="#8b5cf6" />
        <rect x="72" y="28" width="16" height="32" rx="8" fill="#f59e0b" />
        <circle cx="80" cy="15" r="6" fill="#f59e0b" />
        <line x1="88" y1="32" x2="95" y2="18" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
        <line x1="72" y1="32" x2="68" y2="42" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />

        {/* Student 4 - hugging */}
        <ellipse cx="100" cy="16" rx="8" ry="11" fill="#06b6d4" />
        <rect x="92" y="26" width="16" height="34" rx="8" fill="#dc2626" />
        <circle cx="100" cy="13" r="6" fill="#f59e0b" />
        <line x1="92" y1="30" x2="85" y2="35" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
        <line x1="108" y1="30" x2="115" y2="35" stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />

        {/* Party hats */}
        <polygon points="20,6 15,0 25,0" fill="#ff6b6b" />
        <polygon points="50,11 45,5 55,5" fill="#4ecdc4" />
        <polygon points="80,9 75,3 85,3" fill="#ffd700" />
        <polygon points="100,7 95,1 105,1" fill="#ff9ff3" />

        {/* Balloons in hands */}
        {celebrating && (
          <g>
            <line x1="35" y1="20" x2="38" y2="10" stroke="#6b7280" strokeWidth="1" />
            <circle cx="38" cy="8" r="4" fill="#ff6b6b" />

            <line x1="62" y1="25" x2="65" y2="15" stroke="#6b7280" strokeWidth="1" />
            <circle cx="65" cy="13" r="4" fill="#4ecdc4" />
          </g>
        )}
      </svg>
    </div>
  );
}

// ─── Confetti Piece ─────────────────────────────────────────────────────────

function ConfettiPiece({ color, size }: { color: string; size: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        background: color,
        opacity: 0.85,
        borderRadius: `${Math.random() > 0.5 ? '50%' : '2px'}`,
      }}
    />
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Eid4Page() {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setLoaded(true), 300);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      style={{
        position: 'fixed', inset: 0, overflow: 'hidden',
        background: 'linear-gradient(135deg, #0ea5e9 0%, #3b82f6 25%, #8b5cf6 50%, #ec4899 75%, #f59e0b 100%)',
        fontFamily: "Georgia, 'Times New Roman', serif",
        userSelect: 'none',
      }}
    >
      {/* ─── Keyframes ────────────────────────────────────────────────────── */}
      <style>{`
        @keyframes sparkle   { 0%,100%{opacity:.2;transform:scale(.8)} 50%{opacity:1;transform:scale(1.4)} }
        @keyframes balloon   { 0%,100%{transform:translateY(0) rotate(-2deg)} 50%{transform:translateY(-15px) rotate(2deg)} }
        @keyframes confetti  { 0%{transform:translateY(var(--start)) rotate(var(--r0)) translateX(0);opacity:.9} 100%{transform:translateY(110vh) rotate(var(--r1)) translateX(var(--swing));opacity:.3} }
        @keyframes celebrate { 0%,100%{transform:scale(1) translateY(0)} 50%{transform:scale(1.1) translateY(-5px)} }
        @keyframes entrance  { from{opacity:0;transform:translateY(30px) scale(.95)} to{opacity:1;transform:translateY(0) scale(1)} }
        @keyframes title-glow{ 0%,100%{text-shadow:0 0 20px rgba(255,255,255,.5)} 50%{text-shadow:0 0 40px rgba(255,255,255,.9),0 0 60px rgba(255,215,0,.6)} }
        @keyframes float-up  { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-8px)} }
        @keyframes pulse     { 0%,100%{transform:scale(1)} 50%{transform:scale(1.05)} }
        @keyframes wave      { 0%,100%{transform:translateY(0) rotate(0deg)} 25%{transform:translateY(-3px) rotate(1deg)} 75%{transform:translateY(3px) rotate(-1deg)} }
      `}</style>

      {/* ─── Background sparkles ───────────────────────────────────────────── */}
      {SPARKLES.map(s => (
        <div key={s.id} style={{
          position: 'absolute',
          left: `${s.x}%`, top: `${s.y}%`,
          width: `${s.size * 4}px`, height: `${s.size * 4}px`,
          background: 'radial-gradient(circle, #fff, transparent 70%)',
          borderRadius: '50%',
          animation: `sparkle ${s.dur}s ${s.delay}s ease-in-out infinite`,
          pointerEvents: 'none',
        }} />
      ))}

      {/* ─── Floating balloons ──────────────────────────────────────────── */}
      {BALLOONS.map(b => (
        <div key={b.id} style={{
          position: 'absolute',
          left: `${b.x}%`, top: `${b.y}%`,
          animation: `balloon ${b.dur}s ${b.delay}s ease-in-out infinite`,
          pointerEvents: 'none',
        }}>
          <svg width={b.size} height={b.size * 1.2} viewBox="0 0 40 48">
            <ellipse cx="20" cy="18" rx="12" ry="16" fill={b.color} style={{ filter: `drop-shadow(0 4px 8px rgba(0,0,0,.3))` }} />
            <path d="M 20 34 Q 18 40 20 42 Q 22 40 20 34" fill={b.color} />
            <line x1="20" y1="42" x2="20" y2="46" stroke="#6b7280" strokeWidth="1" />
          </svg>
        </div>
      ))}

      {/* ─── Campus scene background ────────────────────────────────────── */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        height: '45%',
        zIndex: 1,
        pointerEvents: 'none',
      }}>
        <CampusBuilding />
      </div>

      {/* ─── Student groups celebrating ──────────────────────────────────── */}
      <StudentGroup x={15} size={80} celebrating />
      <StudentGroup x={35} size={90} celebrating />
      <StudentGroup x={60} size={85} celebrating />
      <StudentGroup x={80} size={75} />

      {/* ─── Main content (floating above campus) ─────────────────────── */}
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center',
        paddingBottom: '15%',
        zIndex: 10,
        gap: 0,
      }}>

        {/* Crescent and star */}
        <div style={{
          marginBottom: '20px',
          opacity: loaded ? 1 : 0,
          transition: 'all 1s 0.2s ease',
          animation: 'float-up 3s ease-in-out infinite',
        }}>
          <svg width="100" height="100" viewBox="0 0 100 100">
            <circle cx="42" cy="50" r="35" fill="#ffd700" style={{ filter: 'drop-shadow(0 0 20px #ffd700)' }} />
            <circle cx="58" cy="42" r="30" fill="#3b82f6" />
            <polygon
              points="75,22 78,30 86,30 80,34 82,42 75,38 68,42 70,34 64,30 72,30"
              fill="#fff"
              style={{ filter: 'drop-shadow(0 0 6px #fff)' }}
            />
          </svg>
        </div>

        {/* Main title */}
        <h1 style={{
          fontSize: 'clamp(2.5rem, 8vw, 6.5rem)',
          fontWeight: 900,
          lineHeight: 1.1,
          textAlign: 'center',
          color: '#fff',
          margin: 0,
          animation: `title-glow 3s ease-in-out infinite, entrance 1s 0.1s ease both`,
          opacity: loaded ? 1 : 0,
          transition: 'opacity 1s 0.1s ease',
        }}>
          Eid ul Fitr
          <br />
          <span style={{
            background: 'linear-gradient(45deg, #ffd700 0%, #ff9500 50%, #ffd700 100%)',
            backgroundSize: '200% auto',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
          }}>
            2026
          </span>
        </h1>

        {/* Campus celebration subtitle */}
        <div style={{
          fontSize: 'clamp(1rem, 2.5vw, 1.8rem)',
          color: 'rgba(255,255,255,.9)',
          textAlign: 'center',
          marginTop: '10px',
          letterSpacing: '2px',
          fontWeight: 600,
          animation: `wave 2s ease-in-out infinite, entrance 1s 0.3s ease both`,
          opacity: loaded ? 1 : 0,
          transition: 'opacity 1s 0.3s ease',
        }}>
          جامعہ کی خوشیاں
        </div>

        {/* Decorative separator */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '12px',
          margin: '20px 0',
          animation: `pulse 2s ease-in-out infinite, entrance 1s 0.5s ease both`,
          opacity: loaded ? 1 : 0,
          transition: 'opacity 1s 0.5s ease',
        }}>
          <div style={{ width: '40px', height: '1px', background: 'linear-gradient(90deg, transparent, #fff)' }} />
          <svg width="16" height="16" viewBox="0 0 16 16">
            <polygon points="8,1 10,6 15,6 11,9 13,15 8,11 3,15 5,9 1,6 6,6" fill="#ffd700" />
          </svg>
          <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#ff6b6b' }} />
          <svg width="16" height="16" viewBox="0 0 16 16">
            <polygon points="8,1 10,6 15,6 11,9 13,15 8,11 3,15 5,9 1,6 6,6" fill="#ffd700" />
          </svg>
          <div style={{ width: '40px', height: '1px', background: 'linear-gradient(270deg, transparent, #fff)' }} />
        </div>

        {/* Campus celebration message */}
        <p style={{
          fontSize: 'clamp(0.9rem, 2vw, 1.2rem)',
          color: 'rgba(255,255,255,.85)',
          textAlign: 'center',
          lineHeight: 1.6,
          maxWidth: '450px',
          margin: 0,
          fontStyle: 'italic',
          animation: `entrance 1s 0.7s ease both`,
          opacity: loaded ? 1 : 0,
          transition: 'opacity 1s 0.7s ease',
        }}>
          As university friends gather to celebrate,<br />
          may the bonds of friendship strengthen<br />
          and joy fill every heart this Eid.
        </p>

        {/* University badge */}
        <div style={{
          marginTop: '25px',
          padding: '8px 24px',
          border: '2px solid rgba(255,215,0,.6)',
          borderRadius: '999px',
          background: 'rgba(0,0,0,.25)',
          backdropFilter: 'blur(10px)',
          color: '#ffd700',
          fontSize: '0.75rem',
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
          fontWeight: 700,
          animation: `pulse 3s ease-in-out infinite, entrance 1s 0.9s ease both`,
          opacity: loaded ? 1 : 0,
          transition: 'opacity 1s 0.9s ease',
        }}>
          🎓 Campus Celebration · ScholarGrid
        </div>
      </div>

      {/* ─── Falling confetti ──────────────────────────────────────────── */}
      {CONFETTI.map(c => (
        <div
          key={c.id}
          style={{
            position: 'absolute',
            left: `${c.x}%`,
            top: `${c.y}px`,
            // CSS custom props for animation
            ['--start' as string]: `${c.y}px`,
            ['--r0' as string]: `${c.rotate}deg`,
            ['--r1' as string]: `${c.rotate + 720}deg`,
            ['--swing' as string]: `${c.swing}px`,
            animation: `confetti ${c.dur}s ${c.delay}s linear infinite`,
            pointerEvents: 'none',
            zIndex: 20,
          } as React.CSSProperties}
        >
          <ConfettiPiece color={c.color} size={c.size} />
        </div>
      ))}
    </div>
  );
}