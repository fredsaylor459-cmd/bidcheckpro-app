import { notFound } from 'next/navigation';
import { isStormClaimEnabled } from '../../lib/storm-claim/flag.js';
import { DISCLAIMER, STATE_LICENSE_NOTE } from '../../lib/storm-claim/copy.js';
import StormClaimApp from './StormClaimApp';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Storm Claim Prep Report — BidCheckPro',
  description: 'Write down storm damage, keep your photos together, and download a PDF you send yourself.',
  robots: { index: false, follow: false },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function StormClaimPage() {
  if (!isStormClaimEnabled()) notFound();
  return <StormClaimApp disclaimer={DISCLAIMER} stateLicenseNote={STATE_LICENSE_NOTE} />;
}
