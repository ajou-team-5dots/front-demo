import type { Metadata } from 'next';

import { V3TestPanel } from '@/components/v3-test/v3-test-panel';

export const metadata: Metadata = {
  title: 'v3 데이터 확인',
  robots: { index: false },
};

// Load check for the dashboard v3 backend API. /api/v3 answers only on the dev server and Vercel
// preview (production: 404), so on production this page shows errors only.
export default function V3TestPage() {
  return <V3TestPanel />;
}
