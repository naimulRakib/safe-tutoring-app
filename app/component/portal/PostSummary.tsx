import { MapPin, Clock, Wallet } from 'lucide-react';
import { CLASS_LEVEL_LABEL, GENDER_LABEL, budget } from '@/lib/portal/labels';
import { Pill, timeAgo } from './ui';

type Post = {
  title?: string; areaName: string; classLevel: string; daysPerWeek: number; budgetMin: number | null;
  budgetMax: number | null; tutorGender: string | null; subjectNames: string[]; createdAt: string;
};

/** The facts about a request, as a tutor sees them (never any student identity). */
export default function PostSummary({ post }: { post: Post }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 mt-1">
        <span className="flex items-center gap-1"><MapPin size={12} />{post.areaName}</span>
        <span>{CLASS_LEVEL_LABEL[post.classLevel as keyof typeof CLASS_LEVEL_LABEL]}</span>
        <span className="flex items-center gap-1"><Clock size={12} />{post.daysPerWeek} days/week</span>
        <span className="flex items-center gap-1"><Wallet size={12} />{budget(post.budgetMin, post.budgetMax)}</span>
        <span>{timeAgo(post.createdAt)}</span>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3">
        {post.subjectNames.map((s) => <Pill key={s}>{s}</Pill>)}
        {post.tutorGender && <Pill>{GENDER_LABEL[post.tutorGender as keyof typeof GENDER_LABEL]} tutor wanted</Pill>}
      </div>
    </>
  );
}
