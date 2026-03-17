import type { JSX } from 'react';
import { notFound } from 'next/navigation';
import StudentJobDetail from './StudentJobDetail';

interface PageProps {
  params: Promise<{ jobId: string }>;
}

export default async function StudentJobDetailPage({
  params,
}: PageProps): Promise<JSX.Element> {
  const { jobId } = await params;

  // Basic UUID format guard before hitting the database.
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(jobId)) {
    notFound();
  }

  return <StudentJobDetail jobId={jobId} />;
}
