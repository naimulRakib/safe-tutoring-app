"use client";

import { useState } from 'react';

// ─── Deterministic star/particle distribution (golden ratio) ───────────────
const PHI = 1.6180339887;

const STARS = Array.from({ length: 140 }, (_, i) => ({
  id: i,
  x: (i * PHI * 100) % 100,
  y: (i * PHI * 61.8) % 100,
  size: (i % 3) * 0.7 + 0.5,
  dur: (i % 5) * 0.7 + 1.8,
  delay: (i % 9) * 0.4,
}));

const PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  x: (i * PHI * 97.3) % 100,
  y: (i * PHI * 53.1) % 100,
  size: (i % 4) * 1.2 + 2,
  dur: (i % 5) * 0.8 + 3.5,
  delay: (i % 7) * 0.6,
  drift: i % 2 === 0 ? 1 : -1,
}));

// ─── Sub-components ────────────────────────────────────────────────────────

function StarSVG({ size, glow = '#ffd700' }: { size: number; glow?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ filter: `drop-shadow(0 0 ${size / 3}px ${glow})` }}>
      <polygon
        points="12,2 14.4,9.6 22,9.6 16,14.4 18.4,22 12,17.6 5.6,22 8,14.4 2,9.6 9.6,9.6"
        fill={glow}
      />
    </svg>
  );
}

function Diamond() {
  return (
    <div
      style={{
        width: 10, height: 10,
        background: 'linear-gradient(135deg, #ffd700, #ff8c00)',
        transform: 'rotate(45deg)',
        boxShadow: '0 0 8px rgba(255,215,0,0.8)',
      }}
    />
  );
}

function CornerOrnament({ top, left }: { top: boolean; left: boolean }) {
  const path = top && left   ? 'M4,32 L4,4 L32,4'
             : top && !left  ? 'M32,4 L60,4 L60,32'
             : !top && left  ? 'M4,32 L4,60 L32,60'
             :                 'M32,60 L60,60 L60,32';
  const cx = left ? 4 : 60;
  const cy = top  ? 4 : 60;
  return (
    <div style={{
      position: 'absolute',
      top:    top    ? 18 : undefined,
      bottom: !top   ? 18 : undefined,
      left:   left   ? 18 : undefined,
      right:  !left  ? 18 : undefined,
      opacity: 0.55,
    }}>
      <svg width="64" height="64" viewBox="0 0 64 64">
        <path d={path} stroke="#ffd700" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r="4" fill="#ffd700" style={{ filter: 'drop-shadow(0 0 4px #ffd700)' }} />
        <circle cx={left ? 32 : 32} cy={top ? 4 : 60} r="2" fill="#ffd700" opacity="0.5" />
      </svg>
    </div>
  );
}

function LanternSVG({ color, small }: { color: string; small?: boolean }) {
  const s = small ? 0.72 : 1;
  return (
    <svg
      width={60 * s} height={130 * s} viewBox="0 0 60 130" fill="none"
      style={{ filter: `drop-shadow(0 0 12px ${color})`, overflow: 'visible' }}
    >
      {/* hanging string */}
      <line x1="30" y1="0" x2="30" y2="14" stroke="#ffd700" strokeWidth="1.5" />
      {/* top cap */}
      <rect x="12" y="12" width="36" height="9" rx="3" fill={color} opacity="0.95" />
      <rect x="18" y="9" width="24" height="5" rx="2" fill={color} opacity="0.7" />
      {/* body */}
      <path d="M18 21 Q6 52 6 70 Q6 88 18 94 L42 94 Q54 88 54 70 Q54 52 42 21 Z" fill={color} opacity="0.75" />
      {/* inner glow */}
      <ellipse cx="30" cy="57" rx="13" ry="22" fill="rgba(255,255,200,0.30)" />
      <ellipse cx="30" cy="57" rx="6"  ry="10" fill="rgba(255,255,255,0.20)" />
      {/* ribs */}
      {[0,1,2,3,4].map(i => (
        <line key={i}
          x1={18 + i * 6} y1="21"
          x2={15 + i * 6 + 1.5} y2="94"
          stroke={color} strokeWidth="0.8" opacity="0.4"
        />
      ))}
      {/* bottom cap */}
      <rect x="12" y="92" width="36" height="9" rx="3" fill={color} opacity="0.95" />
      <rect x="18" y="99" width="24" height="5" rx="2" fill={color} opacity="0.7" />
      {/* tassel */}
      <line x1="30" y1="104" x2="30" y2="120" stroke={color} strokeWidth="1.8" opacity="0.8" />
      <circle cx="30" cy="123" r="5" fill={color} opacity="0.9" style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
      <line x1="22" y1="112" x2="22" y2="124" stroke={color} strokeWidth="1" opacity="0.5" />
      <line x1="38" y1="112" x2="38" y2="124" stroke={color} strokeWidth="1" opacity="0.5" />
    </svg>
  );
}

function GeometricPattern() {
  return (
    <svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="geo" x="0" y="0" width="80" height="80" patternUnits="userSpaceOnUse">
          <polygon points="40,4 76,22 76,58 40,76 4,58 4,22" fill="none" stroke="#ffd700" strokeWidth="0.6" />
          <polygon points="40,18 62,29 62,51 40,62 18,51 18,29" fill="none" stroke="#ffd700" strokeWidth="0.35" opacity="0.7" />
          <circle cx="40" cy="40" r="6" fill="none" stroke="#ffd700" strokeWidth="0.5" />
          <line x1="40" y1="4"  x2="40" y2="18" stroke="#ffd700" strokeWidth="0.4" opacity="0.6" />
          <line x1="76" y1="22" x2="62" y2="29" stroke="#ffd700" strokeWidth="0.4" opacity="0.6" />
          <line x1="76" y1="58" x2="62" y2="51" stroke="#ffd700" strokeWidth="0.4" opacity="0.6" />
          <line x1="40" y1="76" x2="40" y2="62" stroke="#ffd700" strokeWidth="0.4" opacity="0.6" />
          <line x1="4"  y1="58" x2="18" y2="51" stroke="#ffd700" strokeWidth="0.4" opacity="0.6" />
          <line x1="4"  y1="22" x2="18" y2="29" stroke="#ffd700" strokeWidth="0.4" opacity="0.6" />
          <circle cx="40" cy="4"  r="2" fill="#ffd700" opacity="0.4" />
          <circle cx="76" cy="22" r="2" fill="#ffd700" opacity="0.4" />
          <circle cx="76" cy="58" r="2" fill="#ffd700" opacity="0.4" />
          <circle cx="40" cy="76" r="2" fill="#ffd700" opacity="0.4" />
          <circle cx="4"  cy="58" r="2" fill="#ffd700" opacity="0.4" />
          <circle cx="4"  cy="22" r="2" fill="#ffd700" opacity="0.4" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#geo)" />
    </svg>
  );
}

// ─── Main card ──────────────────────────────────────────────────────────────
export default function EidPage() {
  const [mouse, setMouse] = useState({ x: 0.5, y: 0.5 });
  const [hovering, setHovering] = useState(false);

  const rx = (mouse.y - 0.5) * (hovering ? -22 : 0);
  const ry = (mouse.x - 0.5) * (hovering ? 22 : 0);

  return (
    <>
      <style>{`
        @keyframes twinkle   { 0%,100%{opacity:.25;transform:scale(1)}   50%{opacity:1;transform:scale(1.6)}  }
        @keyframes shimmer   { 0%{background-position:-300% center} 100%{background-position:300% center} }
        @keyframes moonGlow  { 0%,100%{filter:drop-shadow(0 0 12px #ffd700)} 50%{filter:drop-shadow(0 0 38px #ffd700) drop-shadow(0 0 70px #ff8c00)} }
        @keyframes textGlow  { 0%,100%{text-shadow:0 0 30px rgba(255,215,0,.5),0 0 60px rgba(255,140,0,.3)} 50%{text-shadow:0 0 60px #ffd700,0 0 100px #ff8c00,0 0 160px rgba(255,200,0,.4)} }
        @keyframes pulseRing { 0%,100%{opacity:.35;transform:scale(1.02)} 50%{opacity:.65;transform:scale(1.07)} }
        @keyframes swing     { 0%,100%{transform:rotate(-9deg)} 50%{transform:rotate(9deg)} }
        @keyframes rise      { from{opacity:0;transform:translateY(50px)} to{opacity:1;transform:translateY(0)} }
        @keyframes drift     { 0%,100%{transform:translateY(0) rotate(0deg);opacity:.7} 50%{transform:translateY(-28px) rotate(180deg);opacity:.3} }
        @keyframes lanternGlow { 0%,100%{filter:drop-shadow(0 0 8px rgba(255,140,0,.6))} 50%{filter:drop-shadow(0 0 26px rgba(255,220,0,1))} }
        @keyframes borderSpin  { from{transform:rotate(0)} to{transform:rotate(360deg)} }
        @keyframes float     { 0%,100%{transform:translateY(0);opacity:.8} 50%{transform:translateY(-14px);opacity:1} }

        .eid-title {
          background: linear-gradient(180deg, #ffffff 0%, #ffd700 35%, #ff8c00 65%, #ffd700 100%);
          background-size: 300% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: shimmer 5s linear infinite;
          font-family: Georgia, "Palatino Linotype", serif;
        }
        .mubarak-title {
          background: linear-gradient(180deg, #fff9c4 0%, #ffd700 40%, #ff6f00 80%, #ffd700 100%);
          background-size: 300% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: shimmer 5s 1.5s linear infinite;
          font-family: Georgia, "Palatino Linotype", serif;
        }
        .arabic-text {
          background: linear-gradient(90deg, #ffd700, #fffde7, #ff8c00, #fffde7, #ffd700);
          background-size: 300% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: shimmer 4s linear infinite;
          font-family: "Scheherazade", "Amiri", Georgia, serif;
        }
      `}</style>

      <div
        className="min-h-screen w-full flex items-center justify-center relative overflow-hidden select-none"
        style={{ background: 'radial-gradient(ellipse at 50% 20%, #1c0942 0%, #06031a 45%, #000000 100%)' }}
        onMouseMove={e => {
          const r = e.currentTarget.getBoundingClientRect();
          setMouse({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
        }}
      >

        {/* ── Stars ─────────────────────────────────────────── */}
        {STARS.map(s => (
          <div key={s.id} className="absolute rounded-full bg-white pointer-events-none" style={{
            left: `${s.x}%`, top: `${s.y}%`,
            width: s.size, height: s.size,
            animation: `twinkle ${s.dur}s ${s.delay}s ease-in-out infinite`,
          }} />
        ))}

        {/* ── Floating gold particles ───────────────────────── */}
        {PARTICLES.map(p => (
          <div key={p.id} className="absolute rounded-full pointer-events-none" style={{
            left: `${p.x}%`, top: `${p.y}%`,
            width: p.size, height: p.size,
            background: 'radial-gradient(circle, #ffd700 40%, #ff8c00)',
            animation: `drift ${p.dur}s ${p.delay}s ease-in-out infinite`,
            opacity: 0.55,
          }} />
        ))}

        {/* ── Background glow orbs ──────────────────────────── */}
        <div className="absolute pointer-events-none" style={{ width: 500, height: 500, borderRadius: '50%', background: 'radial-gradient(circle, rgba(109,40,217,.35), transparent)', top: '5%', left: '5%', filter: 'blur(90px)', animation: 'float 8s ease-in-out infinite' }} />
        <div className="absolute pointer-events-none" style={{ width: 500, height: 500, borderRadius: '50%', background: 'radial-gradient(circle, rgba(6,182,212,.25), transparent)', bottom: '5%', right: '5%', filter: 'blur(90px)', animation: 'float 10s 3s ease-in-out infinite' }} />
        <div className="absolute pointer-events-none" style={{ width: 350, height: 350, borderRadius: '50%', background: 'radial-gradient(circle, rgba(217,119,6,.40), transparent)', top: '30%', left: '50%', transform: 'translateX(-50%)', filter: 'blur(70px)', animation: 'float 6s 1s ease-in-out infinite' }} />

        {/* ── Lanterns (hidden on small screens) ───────────── */}
        <div className="absolute hidden lg:block" style={{ left: '4%', top: '12%', animation: 'swing 5s ease-in-out infinite', transformOrigin: 'top center' }}>
          <LanternSVG color="#f97316" />
        </div>
        <div className="absolute hidden lg:block" style={{ right: '4%', top: '12%', animation: 'swing 5s 2.5s ease-in-out infinite', transformOrigin: 'top center' }}>
          <LanternSVG color="#a855f7" />
        </div>
        <div className="absolute hidden xl:block" style={{ left: '13%', top: '22%', animation: 'swing 6s 1s ease-in-out infinite', transformOrigin: 'top center' }}>
          <LanternSVG color="#10b981" small />
        </div>
        <div className="absolute hidden xl:block" style={{ right: '13%', top: '22%', animation: 'swing 4s 0.5s ease-in-out infinite', transformOrigin: 'top center' }}>
          <LanternSVG color="#0ea5e9" small />
        </div>

        {/* ── 3-D Card ──────────────────────────────────────── */}
        <div
          className="relative w-full mx-4 sm:mx-8"
          style={{ maxWidth: 640, perspective: '1400px', animation: 'rise 1s cubic-bezier(.16,1,.3,1)' }}
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => { setHovering(false); setMouse({ x: 0.5, y: 0.5 }); }}
        >
          {/* pulsing border glow */}
          <div className="absolute inset-0 rounded-[2rem] pointer-events-none" style={{
            background: 'linear-gradient(135deg, #ffd700, #ff8c00, #ffd700)',
            filter: 'blur(24px)',
            opacity: 0.45,
            transform: 'scale(1.06)',
            animation: 'pulseRing 3s ease-in-out infinite',
          }} />

          {/* rotating conic ring */}
          <div className="absolute pointer-events-none" style={{
            inset: -3, borderRadius: '2.2rem',
            background: 'conic-gradient(from 0deg, #ffd700, transparent 30%, #ff8c00 50%, transparent 80%, #ffd700)',
            animation: 'borderSpin 8s linear infinite',
            opacity: 0.5,
          }} />

          {/* Card body */}
          <div
            className="relative rounded-[2rem] overflow-hidden"
            style={{
              transform: `rotateX(${rx}deg) rotateY(${ry}deg)`,
              transformStyle: 'preserve-3d',
              transition: hovering ? 'transform 0.08s ease-out' : 'transform 0.6s ease-out',
              background: 'linear-gradient(155deg, #0e063a 0%, #1a0a50 25%, #0c1a3e 55%, #04031c 100%)',
              boxShadow: '0 60px 120px rgba(0,0,0,.9), 0 20px 50px rgba(109,40,217,.35), inset 0 1px 0 rgba(255,215,0,.25)',
              border: '1px solid rgba(255,215,0,.3)',
            }}
          >
            {/* Geometric pattern overlay */}
            <div className="absolute inset-0 opacity-[0.09] pointer-events-none">
              <GeometricPattern />
            </div>

            {/* Top gold bar */}
            <div className="h-2" style={{ background: 'linear-gradient(90deg, transparent, #ffd700 20%, #ff8c00 50%, #ffd700 80%, transparent)' }} />

            {/* Inner card content */}
            <div className="relative px-8 py-10 sm:px-14 sm:py-14 text-center">

              {/* Corner ornaments */}
              <CornerOrnament top left />
              <CornerOrnament top={true} left={false} />
              <CornerOrnament top={false} left={true} />
              <CornerOrnament top={false} left={false} />

              {/* ── Moon + flanking stars ── */}
              <div className="flex items-center justify-center gap-5 mb-7" style={{ animation: 'moonGlow 4s ease-in-out infinite' }}>
                {/* left star column */}
                <div className="flex flex-col items-center gap-1.5">
                  <StarSVG size={18} />
                  <StarSVG size={11} glow="#ff8c00" />
                  <StarSVG size={7} />
                </div>

                {/* crescent moon */}
                <div className="relative" style={{ width: 100, height: 100 }}>
                  {/* full circle base */}
                  <div style={{
                    position: 'absolute', inset: 0, borderRadius: '50%',
                    background: 'linear-gradient(135deg, #ffd700, #ff8c00)',
                    boxShadow: '0 0 40px rgba(255,215,0,.7), 0 0 80px rgba(255,140,0,.4)',
                  }} />
                  {/* shadow disc that creates crescent */}
                  <div style={{
                    position: 'absolute',
                    top: -4, right: -4,
                    width: 86, height: 86,
                    borderRadius: '50%',
                    background: 'linear-gradient(155deg, #0e063a 0%, #1a0a50 100%)',
                    boxShadow: 'inset 0 0 16px rgba(109,40,217,.6)',
                  }} />
                  {/* star inside crescent */}
                  <div style={{ position: 'absolute', bottom: 16, left: 8, animation: 'twinkle 2.5s ease-in-out infinite' }}>
                    <StarSVG size={20} />
                  </div>
                </div>

                {/* right star column */}
                <div className="flex flex-col items-center gap-1.5">
                  <StarSVG size={18} />
                  <StarSVG size={11} glow="#ff8c00" />
                  <StarSVG size={7} />
                </div>
              </div>

              {/* ── Arabic ── */}
              <div className="arabic-text text-3xl sm:text-4xl font-bold mb-2 tracking-[0.15em]">
                عيد مبارك
              </div>

              {/* ── Main title ── */}
              <h1 className="eid-title text-6xl sm:text-8xl font-black tracking-widest leading-none" style={{ textShadow: 'none' }}>
                Eid
              </h1>
              <h1 className="mubarak-title text-5xl sm:text-7xl font-black tracking-[0.15em] leading-none mb-1" style={{ textShadow: 'none' }}>
                Mubarak
              </h1>

              {/* subtitle sparkle row */}
              <div className="flex items-center justify-center gap-2 mt-4 mb-6">
                <StarSVG size={10} />
                <div style={{ width: 48, height: 1, background: 'linear-gradient(90deg, transparent, #ffd700)' }} />
                <Diamond />
                <div className="text-[10px] font-black tracking-[0.35em] uppercase" style={{ color: 'rgba(255,215,0,.65)' }}>2025</div>
                <Diamond />
                <div style={{ width: 48, height: 1, background: 'linear-gradient(90deg, #ffd700, transparent)' }} />
                <StarSVG size={10} />
              </div>

              {/* ── Greeting text ── */}
              <p className="text-sm sm:text-base leading-relaxed mb-3 font-light tracking-wide" style={{ color: 'rgba(255,220,100,.85)', fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>
                May the blessings of Allah fill your life with happiness<br />
                and open the doors of Heaven for you.
              </p>
              <p className="text-[11px] tracking-[0.35em] uppercase mb-10" style={{ color: 'rgba(255,255,255,.3)' }}>
                Taqabbalallahu Minna Wa Minkum
              </p>

              {/* ── Divider with ornament ── */}
              <div className="flex items-center justify-center gap-3 mb-8">
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, transparent, rgba(255,215,0,.5))' }} />
                <StarSVG size={14} />
                <Diamond />
                <div className="w-8 h-8 rounded-full flex items-center justify-center" style={{ border: '1px solid rgba(255,215,0,.4)', boxShadow: '0 0 12px rgba(255,215,0,.3)' }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'linear-gradient(135deg, #ffd700, #ff8c00)' }} />
                </div>
                <Diamond />
                <StarSVG size={14} />
                <div style={{ flex: 1, height: 1, background: 'linear-gradient(90deg, rgba(255,215,0,.5), transparent)' }} />
              </div>

              {/* ── Brand badge ── */}
              <div className="inline-flex items-center gap-3 px-8 py-3.5 rounded-full" style={{
                background: 'linear-gradient(135deg, rgba(255,215,0,.12), rgba(255,140,0,.08))',
                border: '1px solid rgba(255,215,0,.35)',
                boxShadow: '0 0 24px rgba(255,215,0,.18), inset 0 1px 0 rgba(255,255,255,.06)',
              }}>
                <StarSVG size={10} />
                <span className="text-[11px] font-black tracking-[0.25em] uppercase" style={{ color: '#ffd700' }}>
                  ScholarGrid &nbsp;·&nbsp; Lightborn
                </span>
                <StarSVG size={10} />
              </div>
            </div>

            {/* Bottom gold bar */}
            <div className="h-2" style={{ background: 'linear-gradient(90deg, transparent, #ffd700 20%, #ff8c00 50%, #ffd700 80%, transparent)' }} />
          </div>
        </div>
      </div>
    </>
  );
}
