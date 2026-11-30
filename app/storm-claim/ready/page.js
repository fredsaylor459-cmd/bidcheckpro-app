import { notFound } from 'next/navigation';
import { isStormClaimEnabled } from '../../../lib/storm-claim/flag.js';
import { DISCLAIMER, STATE_LICENSE_NOTE } from '../../../lib/storm-claim/copy.js';
import ReadyApp from './ReadyApp';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Download your storm claim report — BidCheckPro',
  robots: { index: false, follow: false },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function StormClaimReadyPage() {
  if (!isStormClaimEnabled()) notFound();
  return <ReadyApp disclaimer={DISCLAIMER} stateLicenseNote={STATE_LICENSE_NOTE} />;
}
