'use client';

import React from 'react';
import { Radio, Siren } from 'lucide-react';

interface PanicButtonProps {
  activeAlertId: string | null;
  isPanicMode: boolean;
  panicCount: number;
  locationError: string;
  onStart: () => void;
  onCancel: () => void;
  onStop: () => void;
}

export const PanicButton = ({
  activeAlertId,
  isPanicMode,
  panicCount,
  locationError,
  onStart,
  onCancel,
  onStop,
}: PanicButtonProps) => {
  return (
    <div className="sticky top-6">

      {/* STATE: ALERT ACTIVE (TRACKING) */}
      {activeAlertId ? (
        <div className="rounded-2xl p-8 bg-red-600 text-white text-center animate-in zoom-in border border-red-500 shadow-[0_0_50px_rgba(220,38,38,0.5)]">
          <div className="w-16 h-16 mx-auto bg-white/20 rounded-full flex items-center justify-center mb-4 animate-pulse">
            <Radio size={32} className="text-white" />
          </div>
          <h2 className="text-2xl font-black uppercase mb-2">LIVE TRACE ON</h2>
          <p className="text-sm opacity-90 mb-6 font-bold">
            GPS Broadcast Active. <br/>
            Security Team Notified.
          </p>
          <p className="text-xs bg-black/20 p-3 rounded-lg leading-relaxed">
            Keep this page open. Your location is being updated in real-time for our security team.
          </p>
          <button
            onClick={onStop}
            className="mt-6 bg-white text-red-600 px-6 py-2 rounded-full font-bold text-xs hover:bg-gray-100 transition-colors"
          >
            I AM SAFE NOW (STOP)
          </button>
        </div>
      ) : (
        /* STATE: READY / ACTIVATING */
        <div className={`rounded-2xl p-6 border transition-all duration-500 flex flex-col items-center text-center ${isPanicMode ? 'bg-red-900/20 border-red-500 animate-pulse' : 'bg-zinc-900 border-zinc-800'}`}>

          <h3 className={`font-bold uppercase tracking-widest mb-6 ${isPanicMode ? 'text-red-500' : 'text-zinc-400'}`}>
            {isPanicMode ? 'HOLD TO CONFIRM...' : 'EMERGENCY TRIGGER'}
          </h3>

          <button
            onMouseDown={onStart}
            onTouchStart={onStart}
            onMouseUp={onCancel}
            onTouchEnd={onCancel}
            onMouseLeave={onCancel}
            className={`w-40 h-40 rounded-full border-8 shadow-[0_0_50px_rgba(0,0,0,0.5)] flex flex-col items-center justify-center transition-all duration-300 select-none cursor-pointer
              ${isPanicMode
                ? 'bg-red-600 border-red-800 scale-110 shadow-[0_0_100px_rgba(220,38,38,0.6)]'
                : 'bg-gradient-to-b from-zinc-800 to-black border-zinc-700 hover:border-red-500/50 hover:shadow-[0_0_30px_rgba(220,38,38,0.2)]'
              }`}
          >
            {isPanicMode ? (
              <span className="text-6xl font-black text-white">{panicCount}</span>
            ) : (
              <>
                <Siren size={40} className="text-red-500 mb-1" />
                <span className="text-[10px] font-bold text-zinc-400 uppercase">Hold 5s<br/>To Alert</span>
              </>
            )}
          </button>

          <p className="text-xs text-zinc-500 mt-8 leading-relaxed">
            Hold button for 5 seconds to activate <strong>Live Trace</strong> and alert security immediately.
          </p>

          {locationError && <p className="text-red-500 text-xs mt-3 font-bold bg-red-900/20 p-2 rounded">{locationError}</p>}
        </div>
      )}

      {/* Status Indicator */}
      <div className={`mt-4 border p-4 rounded-xl flex items-center justify-between transition-colors ${activeAlertId ? 'bg-red-900/20 border-red-500/50' : 'bg-zinc-900/50 border-zinc-800'}`}>
        <div className="flex items-center gap-3">
          <div className={`w-2 h-2 rounded-full animate-pulse ${activeAlertId ? 'bg-red-500' : 'bg-emerald-500'}`}></div>
          <span className={`text-xs font-bold ${activeAlertId ? 'text-red-400' : 'text-zinc-300'}`}>System Status</span>
        </div>
        <span className={`text-xs font-mono ${activeAlertId ? 'text-red-500 font-bold' : 'text-emerald-500'}`}>
          {activeAlertId ? 'ALERT ACTIVE' : 'ONLINE'}
        </span>
      </div>
    </div>
  );
};
