"use client";

import { useEffect, useState } from 'react';

// ─── Deterministic data (golden ratio — no Math.random hydration mismatch) ──

const PHI = 1.6180339887;

const STARS = Array.from({ length: 70 }, (_, i) => ({
  id: i,
  x: (i * PHI * 100) % 100,
  y: (i * PHI * 48) % 52,          // upper sky only
  size: (i % 3) * 0.6 + 0.5,
  dur: (i % 4) * 1.1 + 1.4,
  delay: (i % 7) * 0.55,
}));

const PETALS = Array.from({ length: 32 }, (_, i) => ({
  id: i,
  x: (i * PHI * 91) % 100,
  size: (i % 3) * 10 + 18,
  dur: (i % 4) * 1.8 + 7,
  delay: (i % 9) * 1.0,
  rotate: (i * 57) % 360,
  swing: i % 2 === 0 ? 55 : -55,
  color: ['#ff6b9d', '#ffa07a', '#ffd700', '#ff85a1', '#ffb6c1', '#ffe4b5'][i % 6],
}));

const ORBS = Array.from({ length: 9 }, (_, i) => ({
  id: i,
  x: (i * PHI * 79) % 100,
  y: 5 + (i * PHI * 43) % 65,
  size: (i % 3) * 140 + 90,
  dur: (i % 3) * 2.5 + 5,
  delay: i * 0.8,
  color: [
    '255,200,50',
    '255,90,140',
    '80,210,200',
  ][i % 3],
  opacity: (i % 4) * 0.015 + 0.05,
}));

const FW = Array.from({ length: 7 }, (_, i) => ({
  id: i,
  x: 6 + (i * PHI * 73) % 88,
  y: 4 + (i * PHI * 31) % 42,
  color: ['#ffd700', '#ff6b9d', '#34d399', '#f59e0b', '#a78bfa', '#60a5fa', '#fb923c'][i],
  delay: i * 1.7,
}));

// ─── Mosque silhouette ───────────────────────────────────────────────────────

function MosqueSVG() {
  return (
    <svg
      viewBox="0 0 1200 300"
      preserveAspectRatio="xMidYMax meet"
      style={{ width: '100%', display: 'block', position: 'absolute', bottom: 0, left: 0 }}
    >
      <defs>
        <linearGradient id="sil" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1a0f3c" />
          <stop offset="100%" stopColor="#0c0820" />
        </linearGradient>
        <radialGradient id="archglow" cx="50%" cy="100%" r="50%">
          <stop offset="0%" stopColor="rgba(255,200,70,0.45)" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
      </defs>

      {/* Ground */}
      <rect x="0" y="268" width="1200" height="32" fill="#0c0820" />

      {/* Far back side buildings */}
      <rect x="30"   y="212" width="50" height="56" rx="2" fill="url(#sil)" />
      <rect x="1120" y="212" width="50" height="56" rx="2" fill="url(#sil)" />
      <rect x="100"  y="198" width="35" height="70" fill="url(#sil)" />
      <rect x="1065" y="198" width="35" height="70" fill="url(#sil)" />

      {/* Left minaret */}
      <rect x="184" y="42" width="24" height="228" fill="url(#sil)" />
      {/* left minaret cone */}
      <path d="M 184 46 L 196 14 L 208 46 Z" fill="url(#sil)" />
      {/* left minaret balconies */}
      <rect x="177" y="100" width="38" height="7" rx="2" fill="url(#sil)" />
      <rect x="177" y="158" width="38" height="6" rx="2" fill="url(#sil)" />
      {/* finial circle */}
      <circle cx="196" cy="13" r="3.5" fill="url(#sil)" />

      {/* Right minaret */}
      <rect x="992" y="42" width="24" height="228" fill="url(#sil)" />
      <path d="M 992 46 L 1004 14 L 1016 46 Z" fill="url(#sil)" />
      <rect x="985" y="100" width="38" height="7" rx="2" fill="url(#sil)" />
      <rect x="985" y="158" width="38" height="6" rx="2" fill="url(#sil)" />
      <circle cx="1004" cy="13" r="3.5" fill="url(#sil)" />

      {/* Left wing body */}
      <rect x="285" y="192" width="178" height="76" fill="url(#sil)" />
      {/* Left wing dome */}
      <path d="M 282 192 Q 374 124 466 192 Z" fill="url(#sil)" />
      {/* left wing finial */}
      <line x1="374" y1="124" x2="374" y2="104" stroke="#1a0f3c" strokeWidth="3" />
      <polygon points="369,106 374,96 379,106" fill="#1a0f3c" />
      <circle cx="374" cy="96" r="3" fill="#1a0f3c" />

      {/* Right wing body */}
      <rect x="737" y="192" width="178" height="76" fill="url(#sil)" />
      {/* Right wing dome */}
      <path d="M 734 192 Q 826 124 918 192 Z" fill="url(#sil)" />
      {/* right wing finial */}
      <line x1="826" y1="124" x2="826" y2="104" stroke="#1a0f3c" strokeWidth="3" />
      <polygon points="821,106 826,96 831,106" fill="#1a0f3c" />
      <circle cx="826" cy="96" r="3" fill="#1a0f3c" />

      {/* Main body */}
      <rect x="428" y="158" width="344" height="110" fill="url(#sil)" />

      {/* Main dome */}
      <path d="M 416 158 Q 600 32 784 158 Z" fill="url(#sil)" />

      {/* Main dome finial */}
      <line x1="600" y1="32" x2="600" y2="4" stroke="#1a0f3c" strokeWidth="3.5" />
      <polygon points="594,8 600,-2 606,8" fill="#1a0f3c" />
      <circle cx="600" cy="4" r="4" fill="#1a0f3c" />

      {/* Decorative golden arched windows — main body */}
      <path d="M 510 228 Q 532 206 554 228" stroke="rgba(255,200,80,0.45)" strokeWidth="1.8" fill="none" />
      <path d="M 566 228 Q 588 206 610 228" stroke="rgba(255,200,80,0.45)" strokeWidth="1.8" fill="none" />
      <path d="M 622 228 Q 644 206 666 228" stroke="rgba(255,200,80,0.45)" strokeWidth="1.8" fill="none" />

      {/* Side wing arched windows */}
      <path d="M 305 248 Q 326 232 347 248" stroke="rgba(255,200,80,0.32)" strokeWidth="1.3" fill="none" />
      <path d="M 354 248 Q 375 232 396 248" stroke="rgba(255,200,80,0.32)" strokeWidth="1.3" fill="none" />
      <path d="M 818 248 Q 839 232 860 248" stroke="rgba(255,200,80,0.32)" strokeWidth="1.3" fill="none" />
      <path d="M 867 248 Q 888 232 909 248" stroke="rgba(255,200,80,0.32)" strokeWidth="1.3" fill="none" />

      {/* Horizon arch glow from below */}
      <ellipse cx="600" cy="270" rx="420" ry="60" fill="url(#archglow)" />
    </svg>
  );
}

// ─── Firework burst ──────────────────────────────────────────────────────────
// Precomputed at module level + rounded to 4dp → no server/browser fp mismatch

const ARMS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * 30 * Math.PI) / 180;
  const r = 28 + (i % 4) * 14;
  return {
    x2: Math.round(Math.cos(a) * r * 10000) / 10000,
    y2: Math.round(Math.sin(a) * r * 10000) / 10000,
  };
});

function Firework({ x, y, color, delay }: { x: number; y: number; color: string; delay: number }) {

  return (
    <div
      style={{
        position: 'absolute',
        left: `${x}%`,
        top: `${y}%`,
        transform: 'translate(-50%,-50%)',
        animation: `fw ${2.8 + (delay % 3) * 0.4}s ease-out ${delay}s infinite`,
        opacity: 0,
        pointerEvents: 'none',
      }}
    >
      <svg width="120" height="120" viewBox="-60 -60 120 120">
        {ARMS.map((a, i) => (
          <line
            key={i}
            x1="0" y1="0"
            x2={a.x2} y2={a.y2}
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.9"
          />
        ))}
        <circle cx="0" cy="0" r="6" fill={color} />
        {/* ring ripple */}
        <circle
          cx="0" cy="0" r="18"
          fill="none"
          stroke={color}
          strokeWidth="1.2"
          opacity="0.5"
        />
      </svg>
    </div>
  );
}

// ─── Petal ───────────────────────────────────────────────────────────────────

function Petal({ color, size }: { color: string; size: number }) {
  return (
    <svg width={size} height={size * 1.4} viewBox="0 0 40 56">
      <ellipse cx="20" cy="28" rx="9" ry="26" fill={color} opacity="0.82"
        style={{ filter: `drop-shadow(0 0 5px ${color}99)` }} />
      <ellipse cx="20" cy="20" rx="5" ry="14" fill="rgba(255,255,255,0.18)" />
    </svg>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Eid2Page() {
  const [vis, setVis] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVis(true), 200);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      style={{
        position: 'fixed', inset: 0, overflow: 'hidden',
        background:
          'linear-gradient(180deg,' +
          '#0d0830 0%,' +
          '#1e0d50 12%,' +
          '#3c1068 24%,' +
          '#7a1e6e 38%,' +
          '#be4560 52%,' +
          '#e07240 66%,' +
          '#f0a030 80%,' +
          '#ffd050 92%,' +
          '#ffe88a 100%)',
        fontFamily: "Georgia, 'Palatino Linotype', serif",
        userSelect: 'none',
      }}
    >
      {/* ─── Keyframes ─────────────────────────────────────────────────────── */}
      <style>{`
        @keyframes twinkle   { 0%,100%{opacity:.55} 50%{opacity:.08} }
        @keyframes orb-rise  { 0%,100%{transform:translate(-50%,-50%) scale(1)} 50%{transform:translate(-50%,-50%) scale(1.18) translateY(-10px)} }
        @keyframes fw        { 0%{opacity:0;transform:translate(-50%,-50%) scale(.1)} 18%{opacity:1;transform:translate(-50%,-50%) scale(1)} 55%{opacity:.7;transform:translate(-50%,-50%) scale(1.3)} 100%{opacity:0;transform:translate(-50%,-50%) scale(1.6)} }
        @keyframes petal     { 0%{transform:translateY(-80px) rotate(var(--r0)) translateX(0);opacity:.9} 100%{transform:translateY(110vh) rotate(var(--r1)) translateX(var(--dx));opacity:.25} }
        @keyframes rise-up   { from{opacity:0;transform:translateY(48px)} to{opacity:1;transform:translateY(0)} }
        @keyframes fade-in   { from{opacity:0} to{opacity:1} }
        @keyframes gold-shift{ 0%{background-position:0% center} 100%{background-position:200% center} }
        @keyframes sun-spin  { from{transform:translate(-50%,-50%) rotate(0deg)} to{transform:translate(-50%,-50%) rotate(360deg)} }
        @keyframes horizon-p { 0%,100%{opacity:.55} 50%{opacity:1} }
        @keyframes badge-glow{ 0%,100%{box-shadow:0 0 12px rgba(255,200,50,.3)} 50%{box-shadow:0 0 30px rgba(255,200,50,.8)} }
        @keyframes dot-pulse  { 0%,100%{transform:scale(1);opacity:.8} 50%{transform:scale(1.6);opacity:1} }
        @keyframes crescent-g{ 0%,100%{filter:drop-shadow(0 0 14px rgba(255,215,0,.6))} 50%{filter:drop-shadow(0 0 32px rgba(255,160,0,1))} }
      `}</style>

      {/* ─── Stars (upper sky, fade near horizon) ──────────────────────────── */}
      {STARS.map(s => (
        <div key={s.id} style={{
          position: 'absolute',
          left: `${s.x}%`, top: `${s.y}%`,
          width: `${s.size * 3.5}px`, height: `${s.size * 3.5}px`,
          borderRadius: '50%', background: '#fff',
          animation: `twinkle ${s.dur}s ${s.delay}s ease-in-out infinite`,
          // stars naturally disappear near horizon (higher y = more transparent)
          opacity: Math.max(0.05, 0.65 - (s.y / 52) * 0.55),
        }} />
      ))}

      {/* ─── Ambient light orbs ─────────────────────────────────────────────── */}
      {ORBS.map(o => (
        <div key={o.id} style={{
          position: 'absolute',
          left: `${o.x}%`, top: `${o.y}%`,
          width: `${o.size}px`, height: `${o.size}px`,
          borderRadius: '50%',
          background: `radial-gradient(circle, rgba(${o.color},${o.opacity + 0.02}), transparent 70%)`,
          transform: 'translate(-50%,-50%)',
          animation: `orb-rise ${o.dur}s ${o.delay}s ease-in-out infinite`,
          pointerEvents: 'none',
          filter: 'blur(2px)',
        }} />
      ))}

      {/* ─── Firework bursts ─────────────────────────────────────────────────── */}
      {FW.map(f => (
        <Firework key={f.id} {...f} />
      ))}

      {/* ─── Sun conic rays (behind mosque, low on horizon) ──────────────────── */}
      <div style={{
        position: 'absolute',
        left: '50%', bottom: '12%',
        width: '900px', height: '900px',
        transform: 'translate(-50%,-50%)',
        animation: 'sun-spin 55s linear infinite',
        background:
          'conic-gradient(' +
          'rgba(255,180,0,.13) 0deg, transparent 18deg,' +
          'rgba(255,160,0,.10) 36deg, transparent 54deg,' +
          'rgba(255,200,0,.11) 72deg, transparent 90deg,' +
          'rgba(255,180,0,.10) 108deg, transparent 126deg,' +
          'rgba(255,160,0,.12) 144deg, transparent 162deg,' +
          'rgba(255,200,0,.10) 180deg, transparent 198deg,' +
          'rgba(255,180,0,.11) 216deg, transparent 234deg,' +
          'rgba(255,160,0,.10) 252deg, transparent 270deg,' +
          'rgba(255,200,0,.12) 288deg, transparent 306deg,' +
          'rgba(255,180,0,.10) 324deg, transparent 342deg)',
        borderRadius: '50%',
        pointerEvents: 'none',
      }} />

      {/* ─── Horizon glow ────────────────────────────────────────────────────── */}
      <div style={{
        position: 'absolute', left: 0, right: 0, bottom: '15%',
        height: '140px',
        background: 'radial-gradient(ellipse 65% 100% at 50% 100%, rgba(255,210,0,.45), transparent)',
        animation: 'horizon-p 5s ease-in-out infinite',
        pointerEvents: 'none',
      }} />

      {/* ─── Main content (floating sky text) ───────────────────────────────── */}
      <div style={{
        position: 'absolute', inset: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center',
        paddingBottom: '28%',   // push up so mosque doesn't overlap
        zIndex: 10,
        gap: 0,
      }}>

        {/* Crescent + star icon */}
        <div style={{
          marginBottom: '14px',
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s ease',
          animation: 'crescent-g 4s ease-in-out infinite',
        }}>
          <svg width="80" height="80" viewBox="0 0 80 80">
            {/* Full golden circle */}
            <circle cx="36" cy="40" r="32" fill="#ffd700" />
            {/* Shadow disc — creates crescent */}
            <circle cx="50" cy="34" r="27" fill="#7a1e6e" />
            {/* Small star beside crescent */}
            <polygon
              points="66,18 68.4,24.8 75.5,24.8 69.8,29.1 72,36 66,31.8 60,36 62.2,29.1 56.5,24.8 63.6,24.8"
              fill="#ffd700"
              style={{ filter: 'drop-shadow(0 0 4px #ffd700)' }}
            />
          </svg>
        </div>

        {/* Arabic */}
        <div style={{
          fontSize: 'clamp(2.2rem, 6.5vw, 5rem)',
          fontWeight: 900,
          letterSpacing: '4px',
          direction: 'rtl',
          background: 'linear-gradient(135deg, #ffe566 0%, #ffffff 40%, #ffaa00 70%, #ffe566 100%)',
          backgroundSize: '200% auto',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
          animation: `gold-shift 4s linear infinite, rise-up 1s 0.1s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.1s ease',
          textShadow: 'none',
          lineHeight: 1.2,
        }}>
          عيد مبارك
        </div>

        {/* Dot divider */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          margin: '10px 0',
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.3s ease',
          animation: 'rise-up 1s 0.3s ease both',
        }}>
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} style={{
              width: i === 2 ? '9px' : '5px',
              height: i === 2 ? '9px' : '5px',
              borderRadius: '50%',
              background: i === 2 ? '#ffd700' : 'rgba(255,215,0,0.5)',
              boxShadow: i === 2 ? '0 0 10px rgba(255,215,0,0.9)' : 'none',
              animation: i === 2 ? `dot-pulse 2s ease-in-out infinite` : 'none',
            }} />
          ))}
        </div>

        {/* English title */}
        <h1 style={{
          fontSize: 'clamp(3.5rem, 11vw, 8.5rem)',
          fontWeight: 900,
          lineHeight: 1,
          textAlign: 'center',
          color: '#ffffff',
          textShadow:
            '0 0 50px rgba(255,200,0,.9),' +
            '0 0 100px rgba(255,140,0,.5),' +
            '0 6px 24px rgba(0,0,0,.4)',
          letterSpacing: '-2px',
          animation: `rise-up 1.1s 0.2s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.2s ease',
          margin: 0,
        }}>
          Eid<br />
          <span style={{
            background: 'linear-gradient(135deg, #ffd700 0%, #ff9500 50%, #ffd700 100%)',
            backgroundSize: '200% auto',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            animation: 'gold-shift 5s linear infinite',
          }}>
            Mubarak
          </span>
        </h1>

        {/* Horizontal rule with ornament */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '14px',
          margin: '16px 0',
          maxWidth: '440px', width: '90%',
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.5s ease',
          animation: 'rise-up 1s 0.5s ease both',
        }}>
          <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, transparent, rgba(255,220,80,.8))' }} />
          <svg width="22" height="22" viewBox="0 0 22 22">
            <polygon
              points="11,1 13.5,8 21,8 15,12.5 17.5,20 11,15.5 4.5,20 7,12.5 1,8 8.5,8"
              fill="#ffd700"
              style={{ filter: 'drop-shadow(0 0 5px #ffd700)' }}
            />
          </svg>
          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ff9500', boxShadow: '0 0 10px rgba(255,149,0,.9)' }} />
          <svg width="22" height="22" viewBox="0 0 22 22">
            <polygon
              points="11,1 13.5,8 21,8 15,12.5 17.5,20 11,15.5 4.5,20 7,12.5 1,8 8.5,8"
              fill="#ffd700"
              style={{ filter: 'drop-shadow(0 0 5px #ffd700)' }}
            />
          </svg>
          <div style={{ flex: 1, height: '1px', background: 'linear-gradient(270deg, transparent, rgba(255,220,80,.8))' }} />
        </div>

        {/* Blessing */}
        <p style={{
          fontSize: 'clamp(.8rem, 1.8vw, 1.05rem)',
          color: 'rgba(255,255,255,.88)',
          textAlign: 'center',
          lineHeight: 1.75,
          letterSpacing: '.06em',
          fontStyle: 'italic',
          maxWidth: '380px',
          margin: 0,
          animation: `rise-up 1.2s 0.65s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.65s ease',
        }}>
          May Allah shower His blessings upon you<br />
          and your loved ones this Eid.
          <br />
          <span style={{ color: 'rgba(255,220,80,.9)', fontStyle: 'normal', fontSize: '.85em' }}>
            Taqabbalallahu Minna Wa Minkum
          </span>
        </p>

        {/* Brand badge */}
        <div style={{
          marginTop: '22px',
          padding: '7px 22px',
          border: '1px solid rgba(255,220,80,.4)',
          borderRadius: '999px',
          background: 'rgba(0,0,0,.22)',
          backdropFilter: 'blur(10px)',
          color: 'rgba(255,255,255,.6)',
          fontSize: '.68rem',
          letterSpacing: '.22em',
          textTransform: 'uppercase',
          animation: `badge-glow 3.5s ease-in-out infinite, rise-up 1s 0.9s ease both`,
          opacity: vis ? 1 : 0,
          transition: 'opacity 0.8s 0.9s ease',
        }}>
          ScholarGrid · Lightborn
        </div>
      </div>

      {/* ─── Falling petals ─────────────────────────────────────────────────── */}
      {PETALS.map(p => (
        <div
          key={p.id}
          style={{
            position: 'absolute',
            left: `${p.x}%`,
            top: '-80px',
            // CSS custom props need cast — safe at runtime
            ['--r0' as string]: `${p.rotate}deg`,
            ['--r1' as string]: `${p.rotate + 320}deg`,
            ['--dx' as string]: `${p.swing}px`,
            animation: `petal ${p.dur}s ${p.delay}s linear infinite`,
            pointerEvents: 'none',
            zIndex: 12,
          } as React.CSSProperties}
        >
          <Petal color={p.color} size={p.size} />
        </div>
      ))}

      {/* ─── Mosque silhouette ───────────────────────────────────────────────── */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        height: '38%',
        zIndex: 6,
        pointerEvents: 'none',
      }}>
        <MosqueSVG />
      </div>

      {/* Ground grass strip */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        height: '4%',
        background: 'linear-gradient(180deg, #0c0820, #060412)',
        zIndex: 7,
      }} />
    </div>
  );
}
