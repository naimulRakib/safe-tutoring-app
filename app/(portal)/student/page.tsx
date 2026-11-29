import Link from 'next/link';
import { Plus, MapPin, Users } from 'lucide-react';
import { requirePage } from '@/lib/portal/session';
import { listMyPosts } from '@/lib/portal/queries';
import { CLASS_LEVEL_LABEL, budget } from '@/lib/portal/labels';
import { Card, EmptyState, PageHeader, Pill, StatusBadge, btnPrimary, timeAgo } from '@/app/component/portal/ui';

export default async function StudentHome() {
  const user = await requirePage('student');
  const posts = await listMyPosts(user.id);

  return (
    <>
      <PageHeader
        title="My tuition requests"
        subtitle="Post what you need. Tutors who teach it apply, and you choose one."
        action={<Link href="/student/posts/new" className={btnPrimary}><Plus size={16} /> New request</Link>}
      />

      {posts.length === 0 ? (
        <EmptyState
          title="No requests yet"
          body="Tell us the subject, class and area, and matching tutors will be able to apply."
          href="/student/posts/new"
          cta="Post your first request"
        />
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <Link key={p.id} href={`/student/posts/${p.id}`} className="block group">
              <Card className="group-hover:border-emerald-500/50 transition">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-lg truncate">{p.title}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 mt-1">
                      <span className="flex items-center gap-1"><MapPin size={12} />{p.areaName}</span>
                      <span>{CLASS_LEVEL_LABEL[p.classLevel as keyof typeof CLASS_LEVEL_LABEL]}</span>
                      <span>{p.daysPerWeek} days/week</span>
                      <span>{budget(p.budgetMin, p.budgetMax)}</span>
                      <span>{timeAgo(p.createdAt)}</span>
                    </div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                  {p.subjectNames.map((s) => <Pill key={s}>{s}</Pill>)}
                  <span className="ml-auto flex items-center gap-1.5 text-sm text-zinc-300">
                    <Users size={14} />
                    {p.applicationCount === 0 ? 'No applications yet'
                      : `${p.applicationCount} application${p.applicationCount > 1 ? 's' : ''}${p.pendingCount ? ` · ${p.pendingCount} waiting for you` : ''}`}
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
