import React from 'react';

export const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid grid-cols-[110px_1fr] items-center gap-4 py-1.5">
    <label className="text-[10px] font-mono text-zinc-500 text-right uppercase tracking-wider">{label}</label>
    {children}
  </div>
);
