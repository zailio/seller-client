'use client';

import Studio from '@/components/studio/Studio';
import { ToastHost } from '@/components/studio/ui';

export default function StudioApp(props) {
  return <ToastHost><Studio {...props} /></ToastHost>;
}
