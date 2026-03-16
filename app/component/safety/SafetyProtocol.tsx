'use client';

import React from 'react';
import { AlertTriangle, Radio, Phone, ShieldAlert } from 'lucide-react';

export const SafetyProtocol = () => {
  const steps = [
    { icon: <AlertTriangle size={20} />, title: "Threat Detected", desc: "You press the Panic Button." },
    { icon: <Radio size={20} />, title: "Live Trace On", desc: "Your GPS is tracked in real-time." },
    { icon: <Phone size={20} />, title: "SMS Sent", desc: "Parents get an SOS link." },
    { icon: <ShieldAlert size={20} />, title: "Security Team", desc: "Immediate intervention initiated." },
  ];

  return (
    <div className="mt-8">
      <h3 className="text-sm font-bold text-zinc-500 uppercase tracking-widest mb-4">How It Works</h3>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {steps.map((step, idx) => (
          <div key={idx} className="bg-zinc-900/50 border border-zinc-800 p-4 rounded-xl relative overflow-hidden group hover:border-emerald-500/30 transition-all">
            <div className="w-10 h-10 bg-zinc-800 rounded-full flex items-center justify-center text-emerald-500 mb-3">
              {step.icon}
            </div>
            <h4 className="font-bold text-white text-sm mb-1">{step.title}</h4>
            <p className="text-xs text-zinc-400 leading-relaxed">{step.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
