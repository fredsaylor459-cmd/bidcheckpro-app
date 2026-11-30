'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

function ReadyBody({ disclaimer, stateLicenseNote }) {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState('working');
  const [message, setMessage] = useState('Checking the payment and building your PDF…');
  const [href, setHref] = useState('');

  useEffect(() => {
    const orderId = searchParams.get('order_id') || window.sessionStorage.getItem('bidcheckpro.stormOrderId') || '';
    const token = window.sessionStorage.getItem('bidcheckpro.stormToken') || '';
    const sessionId = searchParams.get('session_id') || '';
    if (!orderId || !token) {
      setStatus('same-browser');
      setMessage('Open this page in the same browser you used to pay. The report is not emailed.');
      return undefined;
    }
    let cancelled = false;
    let objectUrl = '';
    (async () => {
      try {
        const response = await fetch(`/api/storm-claim/orders/${encodeURIComponent(orderId)}/report`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-storm-claim-token': token,
          },
          body: JSON.stringify(sessionId ? { sessionId } : {}),
        });
        if (cancelled) return;
        const type = response.headers.get('content-type') || '';
        if (!response.ok || !type.includes('pdf')) {
          const data = await response.json().catch(() => ({}));
          setStatus('error');
          setMessage(data.error || 'The PDF is not ready yet.');
          return;
        }
        const blob = await response.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setHref(objectUrl);
        setStatus('ready');
        setMessage('Payment received. Download the PDF and keep a copy. You send it yourself.');
      } catch {
        if (!cancelled) {
          setStatus('error');
          setMessage('The PDF could not be downloaded. Stay on this page and try again.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  return (
    <main style={styles.main}>
      <div style={styles.wrap}>
        <p style={styles.kicker}>BidCheckPro</p>
        <h1 style={styles.h1}>Your storm claim report</h1>
        <div style={styles.saveLoud}>
          Save your PDF now. We do not email it. This download stays in this browser.
        </div>
        <div style={styles.disclaimer} data-testid="storm-disclaimer">{disclaimer}</div>
        <p style={styles.license}>{stateLicenseNote}</p>
        <p style={styles.lede} role="status">{message}</p>
        {status === 'ready' && href && (
          <a data-testid="storm-download" href={href} download="storm-claim-prep-report.pdf" style={styles.button}>
            Download my report (PDF)
          </a>
        )}
        {status === 'error' && (
          <button type="button" onClick={() => window.location.reload()} style={styles.button}>
            Try the download again
          </button>
        )}
        <p style={styles.help}>
          Save this file on your phone or computer. We do not email it, and we do not contact your insurer.
        </p>
        <p><a href="/storm-claim" style={styles.a}>Back to the form</a></p>
      </div>
    </main>
  );
}

export default function ReadyApp(props) {
  return (
    <Suspense fallback={<main style={styles.main}><p style={styles.lede}>Loading…</p></main>}>
      <ReadyBody {...props} />
    </Suspense>
  );
}

const styles = {
  main: { background: '#eceae3', minHeight: '100vh', color: '#161614', fontFamily: 'system-ui, sans-serif', fontSize: 17, lineHeight: 1.45 },
  wrap: { maxWidth: 640, margin: '0 auto', padding: '24px 16px 48px' },
  kicker: { margin: 0, fontSize: 14, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#5c5a54' },
  h1: { fontSize: 32, lineHeight: 1.15, margin: '8px 0 12px' },
  lede: { fontSize: 18 },
  saveLoud: { background: '#8a2b22', color: '#fff', borderRadius: 8, padding: 14, margin: '12px 0', fontSize: 18, fontWeight: 700 },
  disclaimer: { background: '#fff6d8', border: '2px solid #8a5a00', borderRadius: 8, padding: 14, margin: '12px 0' },
  license: { background: '#f8ece9', border: '1px solid #b42318', borderRadius: 8, padding: 14 },
  help: { color: '#3f3d38' },
  button: { display: 'block', textAlign: 'center', textDecoration: 'none', width: '100%', boxSizing: 'border-box', minHeight: 52, marginTop: 12, background: '#111', color: '#fff', border: 0, borderRadius: 6, font: 'inherit', fontSize: 18, fontWeight: 700, padding: '14px 12px', cursor: 'pointer' },
  a: { color: '#161614', fontWeight: 700 },
};
