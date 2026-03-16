'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@/app/utils/supabase/client';
import { ShieldAlert } from 'lucide-react';
import { EmergencyContactForm } from '@/app/component/safety/EmergencyContactForm';
import { SafetyProtocol } from '@/app/component/safety/SafetyProtocol';
import { PanicButton } from '@/app/component/safety/PanicButton';

const DEFAULT_CONTACTS = {
  father: { name: '', phone: '' },
  mother: { name: '', phone: '' }
};

export default function SafetyPage() {
  const supabase = createClient();
  const [loading, setLoading] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [contacts, setContacts] = useState(DEFAULT_CONTACTS);

  const [isPanicMode, setIsPanicMode] = useState(false);
  const [panicCount, setPanicCount] = useState(5);
  const [activeAlertId, setActiveAlertId] = useState<string | null>(null);
  const [locationError, setLocationError] = useState("");

  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    const fetchUser = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setUserId(user.id);
        const { data } = await supabase.from('tutors').select('emergency_contacts').eq('id', user.id).single();
        if (data?.emergency_contacts) {
          setContacts({
            father: { ...DEFAULT_CONTACTS.father, ...(data.emergency_contacts.father || {}) },
            mother: { ...DEFAULT_CONTACTS.mother, ...(data.emergency_contacts.mother || {}) }
          });
        }
      }
    };
    fetchUser();
    return () => stopTracking();
  }, []);

  const handleSaveContacts = async (newContacts: any) => {
    setLoading(true);
    if (userId) {
      const { error } = await supabase.from('tutors').update({ emergency_contacts: newContacts }).eq('id', userId);
      if (!error) {
        alert("Contacts Saved Successfully!");
        setContacts(newContacts);
      }
    }
    setLoading(false);
  };

  const executeSafetyProtocol = () => {
    if (!userId) {
      alert("System Error: User ID not found. Please reload.");
      return;
    }
    if (!navigator.geolocation) {
      setLocationError("GPS not supported.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        console.log("🚀 Creating Alert for:", userId);
        const { data, error } = await supabase.from('safety_alerts').insert({
          user_id: userId,
          latitude: latitude,
          longitude: longitude,
          details: "Panic Button Pressed by Tutor",
          status: 'active'
        }).select().single();

        if (error) {
          console.error("❌ DB Insert Error:", error.message);
          alert(`Connection Error: ${error.message}`);
        } else if (data) {
          console.log("✅ Alert Active. ID:", data.id);
          setActiveAlertId(data.id);
          setIsPanicMode(false);
          watchIdRef.current = navigator.geolocation.watchPosition(
            async (pos) => {
              console.log("📍 Updating GPS:", pos.coords.latitude, pos.coords.longitude);
              await supabase.from('safety_alerts').update({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude
              }).eq('id', data.id);
            },
            (err) => console.error("Watch Error:", err),
            { enableHighAccuracy: true, maximumAge: 0 }
          );
        }
      },
      (err) => {
        console.error("GPS Error:", err);
        setLocationError("GPS Denied. Enable Location Services.");
      },
      { enableHighAccuracy: true }
    );
  };

  const stopTracking = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (countdownRef.current) clearInterval(countdownRef.current);
    setActiveAlertId(null);
    setPanicCount(5);
    setIsPanicMode(false);
  };

  const startPanic = () => {
    if (isPanicMode || activeAlertId) return;
    setIsPanicMode(true);
    let count = 5;
    if (countdownRef.current) clearInterval(countdownRef.current);
    countdownRef.current = setInterval(() => {
      count--;
      setPanicCount(count);
      if (count === 0) {
        clearInterval(countdownRef.current!);
        executeSafetyProtocol();
      }
    }, 1000);
  };

  const cancelPanic = () => {
    if (countdownRef.current) clearInterval(countdownRef.current);
    setIsPanicMode(false);
    setPanicCount(5);
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white p-6 font-sans">
      <div className="max-w-4xl mx-auto">

        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <div className="p-3 bg-emerald-900/20 rounded-xl">
            <ShieldAlert size={32} className="text-emerald-500" />
          </div>
          <div>
            <h1 className="text-2xl font-black uppercase tracking-tighter">Safety Center</h1>
            <p className="text-sm text-zinc-400">Emergency protocols & Live Trace.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* LEFT: Contacts + Protocol */}
          <div className="lg:col-span-2 space-y-8">
            <EmergencyContactForm contacts={contacts} onSave={handleSaveContacts} loading={loading} />
            <SafetyProtocol />
          </div>

          {/* RIGHT: Panic Button */}
          <div className="lg:col-span-1">
            <PanicButton
              activeAlertId={activeAlertId}
              isPanicMode={isPanicMode}
              panicCount={panicCount}
              locationError={locationError}
              onStart={startPanic}
              onCancel={cancelPanic}
              onStop={stopTracking}
            />
          </div>

        </div>
      </div>
    </div>
  );
}
