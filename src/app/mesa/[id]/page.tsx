'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import BillView from '@/components/BillView';

function MesaPageContent() {
  const params = useParams<{ id: string }>();
  return <BillView billId={params.id} />;
}

export default function MesaPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <MesaPageContent />
    </Suspense>
  );
}