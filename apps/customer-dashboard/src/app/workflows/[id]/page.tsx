'use client';

import { useParams, useSearchParams } from 'next/navigation';
import WorkflowEditor from '@/components/workflow/WorkflowEditor';

type TabId = 'overview' | 'steps' | 'test';

export default function EditWorkflowPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const workflowId = params.id as string;
  const initialTab = (searchParams.get('tab') as TabId) || 'overview';

  return <WorkflowEditor workflowId={workflowId} initialTab={initialTab} />;
}
