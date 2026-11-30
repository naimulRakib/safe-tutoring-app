import Link from 'next/link';
import { BadgeCheck, MapPin, GraduationCap } from 'lucide-react';
import type { TutorCard } from '@/lib/portal/queries';
import { budget } from '@/lib/portal/labels';
import { Card, Pill, Stars } from './ui';

export default function TutorCardView({ tutor }: { tutor: TutorCard }) {
  return (
    <Link href={`/tutors/${tutor.tutorId}`} className="block group min-w-0">
      <Card className="h-full group-hover:border-emerald-500/50 transition">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-bold text-lg break-words flex items-center gap-1.5">
              {tutor.fullName}
              {tutor.isVerified && <BadgeCheck size={16} className="text-emerald-400 shrink-0" aria-label="Verified" />}
            </p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400 mt-1">
              {tutor.areaName && <span className="flex items-center gap-1"><MapPin size={12} />{tutor.areaName}</span>}
              {tutor.institution && <span className="flex items-center gap-1"><GraduationCap size={12} />{tutor.institution}</span>}
            </div>
          </div>
          <span className="shrink-0"><Stars rating={tutor.avgRating} count={tutor.reviewCount} /></span>
        </div>
        {tutor.subjectNames.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {tutor.subjectNames.slice(0, 5).map((s) => <Pill key={s}>{s}</Pill>)}
            {tutor.subjectNames.length > 5 && <Pill>+{tutor.subjectNames.length - 5}</Pill>}
          </div>
        )}
        <p className="text-sm text-zinc-400 mt-3">Fee: <span className="text-white font-semibold">{budget(tutor.rateMin, tutor.rateMax)}</span> / month</p>
      </Card>
    </Link>
  );
}
