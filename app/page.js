'use client';

import { useState } from 'react';

export default function Home() {
  const [bidText, setBidText] = useState('');
  const [secondBidText, setSecondBidText] = useState('');
  const [trade, setTrade] = useState('');
  const [zip, setZip] = useState('');
  const [side, setSide] = useState('sending');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function runPreview() {
    setError('');
    setResult(null);
    if (!bidText.trim()) {
      setError('Paste a bid first.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bidText, side, consent, zip, trade }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setResult(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function runCompare() {
    setError('');
    setResult(null);
    if (!bidText.trim() || !secondBidText.trim()) {
      setError('Paste two bids to compare.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bidText, secondBidText, side, consent, zip, trade }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setResult(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function startCheckout(tier) {
    setError('');
    if (!bidText.trim()) {
      setError('Paste a bid first.');
      return;
    }
    if (tier === 'compare' && !secondBidText.trim()) {
      setError('Paste a second bid to compare.');
      return;
    }
    if (!consent) {
      setError('Consent is required before the bid is stored.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier, bidText, secondBidText, side, consent, zip, trade }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error || 'Checkout failed');
      if (zip) sessionStorage.setItem('bidcheckpro.zip', zip);
      if (data.accessToken) sessionStorage.setItem('bidcheckpro.accessToken', data.accessToken);
      if (data.bidId) sessionStorage.setItem('bidcheckpro.bidId', data.bidId);
      window.location.href = data.url;
    } catch (e) {
      setError(e.message);
      setLoading(false);
    }
  }

  const framing = trade === 'framing';

  async function uploadFile(file, which) {
    if (!file) return;
    setError('');
    if (file.size > 4 * 1024 * 1024) {
      setError('File too big. Paste the text or use a smaller photo.');
      return;
    }
    setLoading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('consent', consent ? 'true' : 'false');
      const res = await fetch('/api/extract', { method: 'POST', body });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error((data && data.error) || 'File too big. Paste the text or use a smaller photo.');
      }
      if (which === 'second') setSecondBidText((data && data.text) || '');
      else setBidText((data && data.text) || '');
    } catch (e) {
      setError(e.message || 'File too big. Paste the text or use a smaller photo.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.main}>
      <div style={styles.wrap}>
        <h1 style={styles.h1}>BidCheckPro</h1>
        <p style={styles.lede}>
          Paste a bid, or upload a PDF or a photo of the bid or the plans. The preview names what is not in a roof, kitchen, bath, framing, or ground-up new-build bid, checks the math twice, and checks the contract paperwork.
          Built on 36 years of trades experience.
        </p>

        <div style={styles.card}>
          <label style={styles.label}>What kind of bid is this?</label>
          <select value={trade} onChange={(e) => setTrade(e.target.value)} style={styles.input}>
            <option value="">Not sure. Check the whole bid.</option>
            <option value="framing">Framing</option>
            <option value="newbuild">New build, ground-up to turnkey</option>
          </select>

          <label style={styles.label}>Which side of this bid are you on?</label>
          <select value={side} onChange={(e) => setSide(e.target.value)} style={styles.input}>
            <option value="sending">I'm sending this bid (find what I left off)</option>
            <option value="receiving">I received this bid (find padding before I sign)</option>
          </select>

          {framing && (
            <p style={styles.note}>Framing check. Upload the plans or the bid. The review looks for engineering, stamped plans, truss drawings, header sizing, hardware, sheathing, the permit, and the inspection.</p>
          )}

          <label style={styles.label}>{framing ? 'Upload the plans or the bid' : 'Upload a PDF or photo'}</label>
          <input
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            style={styles.input}
            onChange={(e) => uploadFile(e.target.files && e.target.files[0], 'first')}
          />

          <label style={styles.label}>{framing ? 'Or paste the bid' : 'Paste the bid'}</label>
          <textarea
            value={bidText}
            onChange={(e) => setBidText(e.target.value)}
            placeholder="Labor $1,000&#10;Materials $800&#10;Electrical $360&#10;Total $2,660"
            style={styles.textarea}
          />

          <label style={styles.label}>Job ZIP, optional</label>
          <input
            value={zip}
            onChange={(e) => setZip(e.target.value)}
            placeholder="75201"
            style={styles.input}
          />

          {!framing && (
            <>
              <label style={styles.label}>Second bid, for a comparison</label>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                style={styles.input}
                onChange={(e) => uploadFile(e.target.files && e.target.files[0], 'second')}
              />
              <textarea
                value={secondBidText}
                onChange={(e) => setSecondBidText(e.target.value)}
                placeholder="Labor $1,000&#10;Materials $800&#10;Electrical $360&#10;Total $2,160"
                style={styles.textarea}
              />
            </>
          )}

          <label style={styles.consent}>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I consent to storing this bid and sending it for model review.
          </label>

          <div style={styles.actions}>
            <button type="button" onClick={runPreview} disabled={loading} style={styles.btn}>
              {loading ? 'Reviewing…' : 'Free preview'}
            </button>
            {!framing && (
              <button type="button" onClick={runCompare} disabled={loading} style={styles.btn}>
                Compare these two bids
              </button>
            )}
          </div>
          <p style={styles.note}>
            Without consent, the preview stays on this server and is not sent to a model. Checkout prices are fixed on the server at $79, $149, and $359.
          </p>
          {error && <p style={styles.error}>{error}</p>}
        </div>

        {result && (
          <div style={styles.result}>
            <h2>Review</h2>
            {result.preview && <p style={styles.note}>Free preview.</p>}
            {result.tally && <p><strong>{result.tally.line}</strong></p>}
            <p><strong>Summary:</strong> {result.summary}</p>
            {result.lockedCount > 0 && (
              <p style={styles.note}>Unlock the full report: {result.lockedCount} more items.</p>
            )}
            {result.comparison && (
              <p style={styles.note}>
                Bid A {formatCents(result.comparison.bidACents)} · Bid B {formatCents(result.comparison.bidBCents)}
                {result.comparison.differenceCents != null ? ` · difference ${formatCents(result.comparison.differenceCents)}` : ''}
                {result.comparison.adjustedACents != null ? ` · apples-to-apples A ${formatCents(result.comparison.adjustedACents)}` : ''}
                {result.comparison.adjustedBCents != null ? ` · apples-to-apples B ${formatCents(result.comparison.adjustedBCents)}` : ''}
              </p>
            )}
            {result.terms && result.terms.bidA && <TermsTable terms={result.terms} />}
            {Array.isArray(result.paperwork) && <Paperwork rows={result.paperwork} />}
            {result.preview && Number.isInteger(result.paperworkCount) && result.paperworkCount > 0 && (
              <p style={styles.note}>Contract paperwork: {result.paperworkCount} items are in the full report.</p>
            )}
            {result.licenseLookup && Array.isArray(result.licenseLookup.lookups) && result.licenseLookup.lookups.length > 0 && (
              <p style={styles.note}>
                {result.licenseLookup.note}{' '}
                {result.licenseLookup.lookups.map((row, index) => (
                  <span key={`${row.url}-${index}`}>
                    {index > 0 ? ' · ' : ''}
                    <a href={row.url}>{row.board}</a>
                  </span>
                ))}
              </p>
            )}
            {result.localPrices && <p style={styles.note}>{result.localPrices.note}</p>}
            <FlagList flags={result.flags || []} groups={result.groups} />
            {result.questions && (
              <div>
                <h3>Questions to ask</h3>
                <ul>{result.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
              </div>
            )}
          </div>
        )}

        <h2 style={{ marginTop: 40 }}>Pricing</h2>
        <div style={styles.pricing}>
          <div style={styles.plan}>
            <h3>Single bid</h3>
            <div style={styles.price}>$79</div>
            <p>One full line-by-line review</p>
            <button type="button" onClick={() => startCheckout('single')} style={styles.btn}>Check one bid</button>
          </div>
          <div style={styles.plan}>
            <h3>Compare bids</h3>
            <div style={styles.price}>$149</div>
            <p>Two bids, totals, and scope differences</p>
            <button type="button" onClick={() => startCheckout('compare')} style={styles.btn}>Compare my bids</button>
          </div>
          <div style={styles.plan}>
            <h3>Full project</h3>
            <div style={styles.price}>$359</div>
            <p>Change orders and the draw schedule</p>
            <button type="button" onClick={() => startCheckout('full')} style={styles.btn}>Cover my project</button>
          </div>
        </div>
      </div>
    </main>
  );
}

function FlagLine({ flag }) {
  const direct = String(flag.issue || '').startsWith('Not in this bid');
  const tone = flag.issue === 'Checked twice' ? styles.ok : flag.severity === 'high' ? styles.flag : styles.check;
  return (
    <div style={tone}>
      <strong>{direct ? flag.issue : flag.line}</strong>
      {!direct && ` — ${flag.issue}`}
      {flag.severity === 'high' ? ' (high)' : ''}
      <div style={styles.noteText}>{flag.note}</div>
      {flag.where && <div style={styles.noteText}>{flag.where}</div>}
    </div>
  );
}

function Paperwork({ rows }) {
  return (
    <div>
      <h3>Contract paperwork</h3>
      {rows.map((row) => (
        <div key={row.id} style={styles.noteText}>
          <strong>{row.name}</strong> — {row.status}. {row.question}
        </div>
      ))}
    </div>
  );
}

function TermsTable({ terms }) {
  const rows = [
    ['Deposit', 'deposit'],
    ['Warranty', 'warranty'],
    ['Timeline', 'timeline'],
    ['Exclusions', 'exclusions'],
  ];
  return (
    <div>
      <h3>Terms side by side</h3>
      {rows.map(([label, key]) => (
        <p key={key} style={styles.noteText}>
          <strong>{label}.</strong> Bid A ({terms.bidA[key].status}): {terms.bidA[key].text}
          {' · '}
          Bid B ({terms.bidB[key].status}): {terms.bidB[key].text}
        </p>
      ))}
    </div>
  );
}

function FlagList({ flags, groups }) {
  if (groups) {
    const sections = [
      ['Fix first', groups.fixFirst],
      ['Missing from bid', groups.missing],
      ['Paperwork', groups.paperwork],
      ['Vague items', groups.vague],
    ];
    return (
      <div>
        {sections.map(([title, rows]) => (rows && rows.length ? (
          <div key={title}>
            <h3 style={{ margin: '16px 0 4px' }}>{title} ({rows.length})</h3>
            {rows.map((flag, index) => <FlagLine key={`${title}-${index}`} flag={flag} />)}
          </div>
        ) : null))}
      </div>
    );
  }
  return (
    <div>
      {flags.map((flag, index) => <FlagLine key={`flag-${index}`} flag={flag} />)}
    </div>
  );
}

function formatCents(cents) {
  if (cents == null) return 'n/a';
  if (cents % 100 === 0) return `$${cents / 100}`;
  return `$${(cents / 100).toFixed(2)}`;
}

const styles = {
  main: { background: '#eceae3', minHeight: '100vh', fontFamily: 'system-ui, sans-serif', color: '#161614' },
  wrap: { maxWidth: 880, margin: '0 auto', padding: '32px 20px' },
  h1: { fontSize: '2.4rem', margin: '0 0 8px', letterSpacing: '-0.03em' },
  lede: { color: '#5c5a54', fontSize: '1.05rem', marginBottom: 24 },
  card: { background: '#f6f4ee', border: '1px solid #c9c5b8', borderRadius: 8, padding: 20, marginBottom: 24 },
  label: { display: 'block', margin: '12px 0 4px', fontWeight: 600 },
  consent: { display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 12, fontSize: 14 },
  input: { width: '100%', padding: 10, border: '1px solid #c9c5b8', borderRadius: 4, font: 'inherit', boxSizing: 'border-box' },
  textarea: { width: '100%', minHeight: 140, padding: 12, border: '1px solid #c9c5b8', borderRadius: 4, fontFamily: 'ui-monospace, monospace', fontSize: 13, boxSizing: 'border-box' },
  actions: { display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' },
  btn: { background: '#111', color: '#fff', border: 0, padding: '12px 18px', borderRadius: 4, cursor: 'pointer', fontWeight: 600 },
  error: { color: '#b42318', marginTop: 8 },
  result: { background: '#f6f4ee', border: '1px solid #c9c5b8', borderRadius: 8, padding: 20, marginTop: 16 },
  flag: { background: '#f8ece9', borderLeft: '3px solid #b42318', padding: '10px 12px', margin: '8px 0' },
  check: { background: '#f8f1e4', borderLeft: '3px solid #8a5a12', padding: '10px 12px', margin: '8px 0' },
  ok: { background: '#e7f2ea', borderLeft: '3px solid #1f7a3a', padding: '10px 12px', margin: '8px 0' },
  noteText: { fontSize: 14, marginTop: 4 },
  note: { color: '#5c5a54', fontSize: 14 },
  pricing: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 },
  plan: { background: '#f6f4ee', border: '1px solid #c9c5b8', borderRadius: 8, padding: 16 },
  price: { fontSize: '2rem', fontWeight: 700, margin: '4px 0' },
};
