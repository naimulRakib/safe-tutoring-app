'use client';

import React, { useState, useEffect } from 'react';
import { UserPlus, CheckCircle, Activity } from 'lucide-react';

const DEFAULT_CONTACTS = {
  father: { name: '', phone: '' },
  mother: { name: '', phone: '' }
};

interface EmergencyContactFormProps {
  contacts: typeof DEFAULT_CONTACTS;
  onSave: (c: any) => void;
  loading: boolean;
}

export const EmergencyContactForm = ({ contacts, onSave, loading }: EmergencyContactFormProps) => {
  const [formData, setFormData] = useState(DEFAULT_CONTACTS);

  useEffect(() => {
    if (contacts) {
      setFormData({
        father: { ...DEFAULT_CONTACTS.father, ...(contacts.father || {}) },
        mother: { ...DEFAULT_CONTACTS.mother, ...(contacts.mother || {}) }
      });
    }
  }, [contacts]);

  const handleChange = (parent: 'father' | 'mother', field: 'name' | 'phone', value: string) => {
    setFormData((prev: any) => ({
      ...prev,
      [parent]: { ...(prev[parent] || {}), [field]: value }
    }));
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
      <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
        <UserPlus size={20} className="text-emerald-500"/> Trusted Contacts
      </h3>
      <p className="text-xs text-zinc-400 mb-6">
        These numbers will receive an immediate SMS with your live location if you trigger a Safety Alert.
      </p>

      <div className="space-y-6">
        {['father', 'mother'].map((parent) => (
          <div key={parent} className="space-y-3">
            <label className="text-xs font-bold text-zinc-500 uppercase">{parent} / Guardian</label>
            <div className="grid grid-cols-2 gap-4">
              <input
                placeholder="Name"
                className="bg-black border border-zinc-700 rounded-lg p-3 text-sm text-white focus:border-emerald-500 outline-none"
                value={(formData as any)[parent].name}
                onChange={(e) => handleChange(parent as 'father'|'mother', 'name', e.target.value)}
              />
              <input
                placeholder="Phone"
                className="bg-black border border-zinc-700 rounded-lg p-3 text-sm text-white focus:border-emerald-500 outline-none"
                value={(formData as any)[parent].phone}
                onChange={(e) => handleChange(parent as 'father'|'mother', 'phone', e.target.value)}
              />
            </div>
          </div>
        ))}

        <button
          onClick={() => onSave(formData)}
          disabled={loading}
          className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl transition-all disabled:opacity-50 flex justify-center items-center gap-2"
        >
          {loading ? <Activity className="animate-spin" size={18} /> : <CheckCircle size={18} />}
          {loading ? 'Saving...' : 'Save Emergency Contacts'}
        </button>
      </div>
    </div>
  );
};
