'use client';

import { useEffect, useState } from 'react';

const EMPTY = {
  homeownerName: '',
  address1: '',
  address2: '',
  city: '',
  state: '',
  zip: '',
  stormName: '',
  dateOfLoss: '',
  insurerName: '',
  roofType: '',
  roofAgeYears: '',
  roofAgeUnknown: false,
  layers: '',
  observations: [],
  seenNotes: '',
  squares: '',
  squaresUnknown: false,
  stories: '',
  pitch: '',
  pitchUnknown: false,
  measurementNotes: '',
  educationConsent: false,
};

function dollars(cents) {
  if (cents == null) return '';
  if (cents % 100 === 0) return `$${cents / 100}`;
  return `$${(cents / 100).toFixed(2)}`;
}

function claimPayload(form) {
  return {
    homeownerName: form.homeownerName,
    address1: form.address1,
    address2: form.address2,
    city: form.city,
    state: form.state,
    zip: form.zip,
    stormName: form.stormName,
    dateOfLoss: form.dateOfLoss,
    insurerName: form.insurerName,
    roofType: form.roofType,
    roofAgeYears: form.roofAgeUnknown ? null : form.roofAgeYears,
    roofAgeUnknown: form.roofAgeUnknown,
    layers: form.layers,
    observations: form.observations,
    seenNotes: form.seenNotes,
    squares: form.squaresUnknown ? '' : form.squares,
    stories: form.stories,
    pitch: form.pitchUnknown ? '' : form.pitch,
    measurementNotes: form.measurementNotes,
    educationConsent: form.educationConsent,
  };
}

async function fileToJpeg(file) {
  const source = await loadImage(file);
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (typeof source.close === 'function') source.close();
  let quality = 0.72;
  let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (blob && blob.size > 1100000) {
    quality = 0.5;
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  }
  if (!blob || blob.size > 1100000) {
    throw new Error('too-large');
  }
  return blob;
}

function loadImage(file) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(file);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    image.src = url;
  });
}

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const size = 0x8000;
  for (let i = 0; i < bytes.length; i += size) {
    binary += String.fromCharCode(...bytes.subarray(i, i + size));
  }
  return btoa(binary);
}

export default function StormClaimApp({ disclaimer, stateLicenseNote }) {
  const [config, setConfig] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [photos, setPhotos] = useState([]);
  const [price, setPrice] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [draft, setDraft] = useState(null);
  const [savedOrderId, setSavedOrderId] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch('/api/storm-claim/config');
        const data = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setError(data.error || 'This form is not available right now.');
          return;
        }
        setConfig(data);
        setPrice(data.price);
      } catch {
        if (!cancelled) setError('The form could not be loaded. Refresh the page and try again.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const orderId = window.sessionStorage.getItem('bidcheckpro.stormOrderId') || '';
    const token = window.sessionStorage.getItem('bidcheckpro.stormToken') || '';
    if (!orderId || !token) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`/api/storm-claim/orders/${encodeURIComponent(orderId)}/status`, {
          headers: { 'x-storm-claim-token': token },
        });
        const data = await response.json();
        if (!cancelled && response.ok && data.paid) setSavedOrderId(orderId);
      } catch {
        /* The form still works if the saved report cannot be checked. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function patch(partial) {
    setForm((current) => ({ ...current, ...partial }));
    setDraft(null);
  }

  function toggleObservation(id) {
    setForm((current) => {
      const has = current.observations.includes(id);
      return {
        ...current,
        observations: has
          ? current.observations.filter((item) => item !== id)
          : [...current.observations, id],
      };
    });
    setDraft(null);
  }

  function applyPrefill() {
    if (!config) return;
    patch({
      state: config.prefill.state,
      stormName: config.prefill.stormName,
      dateOfLoss: config.prefill.dateOfLoss,
    });
  }

  async function onFiles(event) {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    setError('');
    const room = 20 - photos.length;
    if (room <= 0) {
      setError('You can add up to 20 photos.');
      return;
    }
    const chosen = files.slice(0, room);
    if (files.length > room) setNotice('Only the first photos that fit under 20 were added.');
    setBusy('Reading photos…');
    try {
      const next = [];
      for (const file of chosen) {
        const blob = await fileToJpeg(file);
        const dataBase64 = await blobToBase64(blob);
        const previewUrl = URL.createObjectURL(blob);
        const base = (file.name || 'photo').replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 60);
        next.push({
          localId: `${Date.now()}-${next.length}-${Math.random().toString(16).slice(2)}`,
          filename: `${base || 'photo'}.jpg`,
          caption: '',
          location: '',
          notes: '',
          suggestion: '',
          previewUrl,
          dataBase64,
        });
      }
      setPhotos((current) => [...current, ...next]);
      setDraft(null);
    } catch {
      setError('One photo could not be read. Use a JPG or PNG from your phone and try again.');
    } finally {
      setBusy('');
    }
  }

  function updatePhoto(localId, partial) {
    setPhotos((current) => current.map((photo) => (
      photo.localId === localId ? { ...photo, ...partial } : photo
    )));
    setDraft(null);
  }

  function removePhoto(localId) {
    setPhotos((current) => {
      const found = current.find((photo) => photo.localId === localId);
      if (found?.previewUrl) URL.revokeObjectURL(found.previewUrl);
      return current.filter((photo) => photo.localId !== localId);
    });
    setDraft(null);
  }

  async function suggestCaption(photo) {
    setError('');
    setBusy('Writing a caption suggestion…');
    try {
      const response = await fetch('/api/storm-claim/captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: photo.filename,
          location: photo.location,
          notes: photo.notes,
          observations: form.observations,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No suggestion.');
      if (!data.caption) {
        setError(data.error || 'Type a location or a note first. Then you can ask for a suggestion.');
        return;
      }
      updatePhoto(photo.localId, { suggestion: data.caption });
    } catch (err) {
      setError(err.message || 'A caption suggestion was not available. Type your own.');
    } finally {
      setBusy('');
    }
  }

  async function start(kind) {
    setError('');
    setNotice('');
    if (!form.educationConsent) {
      setError('Check the box that says you will send this report yourself.');
      return;
    }
    if (photos.length < 1) {
      setError('Add at least one photo of the damage.');
      return;
    }
    const shown = price?.amountCents;
    setBusy('Saving your form…');
    let current = draft;
    try {
      if (!current) {
        const response = await fetch('/api/storm-claim/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(claimPayload(form)),
        });
        const data = await response.json();
        if (!response.ok) {
          const details = Array.isArray(data.errors) ? data.errors.join(' ') : '';
          throw new Error(details || data.error || 'The form could not be saved.');
        }
        if (shown != null && data.amountCents > shown) {
          setDraft({
            orderId: data.orderId,
            accessToken: data.accessToken,
            amountCents: data.amountCents,
            uploadedCount: 0,
          });
          setPrice((currentPrice) => ({
            ...(currentPrice || {}),
            amountCents: data.amountCents,
            launchPrice: data.launchPrice,
            launchRemaining: 0,
          }));
          setNotice(`The launch price was just used up. The price is now ${dollars(data.amountCents)}. Press the button again if you want to continue.`);
          setBusy('');
          return;
        }
        current = {
          orderId: data.orderId,
          accessToken: data.accessToken,
          amountCents: data.amountCents,
          uploadedCount: 0,
        };
        setDraft(current);
        setPrice((currentPrice) => ({
          ...(currentPrice || {}),
          amountCents: data.amountCents,
          launchPrice: data.launchPrice,
        }));
      }
      const headers = {
        'Content-Type': 'application/json',
        'x-storm-claim-token': current.accessToken,
      };
      for (let index = current.uploadedCount || 0; index < photos.length; index += 1) {
        setBusy(`Uploading photo ${index + 1} of ${photos.length}…`);
        const photo = photos[index];
        const response = await fetch(`/api/storm-claim/orders/${current.orderId}/photos`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            filename: photo.filename,
            caption: photo.caption,
            location: photo.location,
            notes: photo.notes,
            dataBase64: photo.dataBase64,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'A photo could not be uploaded.');
        current = { ...current, uploadedCount: index + 1 };
        setDraft(current);
      }
      window.sessionStorage.setItem('bidcheckpro.stormToken', current.accessToken);
      window.sessionStorage.setItem('bidcheckpro.stormOrderId', current.orderId);
      if (kind === 'mock') {
        setBusy('Recording the practice payment…');
        const response = await fetch(`/api/storm-claim/orders/${current.orderId}/mock-pay`, {
          method: 'POST',
          headers,
        });
        const data = await response.json();
        if (!response.ok || !data.paid) throw new Error(data.error || 'Practice payment did not finish.');
        window.location.href = `/storm-claim/ready?order_id=${encodeURIComponent(current.orderId)}`;
        return;
      }
      setBusy(config.livePayments ? 'Opening the card page…' : 'Opening test-mode checkout…');
      const response = await fetch(`/api/storm-claim/orders/${current.orderId}/checkout`, {
        method: 'POST',
        headers,
      });
      const data = await response.json();
      if (!response.ok || !data.url) throw new Error(data.error || 'Checkout could not be started.');
      if (data.alreadyPaid) {
        window.location.href = `/storm-claim/ready?order_id=${encodeURIComponent(current.orderId)}`;
        return;
      }
      window.location.href = data.url;
    } catch (err) {
      const message = err.message || 'Something went wrong. Nothing was sent to an insurer.';
      if (current?.orderId) {
        setDraft(current);
        setError(`${message} Press the button again to continue with this same price.`);
      } else {
        setError(message);
      }
      setBusy('');
    }
  }

  const licenseHit = config && form.state && config.licenseStates.includes(form.state);
  const amountLabel = price ? dollars(price.amountCents) : '';

  return (
    <main style={styles.main}>
      <div style={styles.wrap}>
        <p style={styles.kicker}>BidCheckPro</p>
        <h1 style={styles.h1}>Storm claim prep report</h1>
        <p style={styles.lede}>
          Put your photos and notes in one PDF. You keep the file. You send it yourself.
          We do not call your insurance company.
        </p>
        <details style={styles.details}>
          <summary style={styles.summary}>Read the legal limits</summary>
          <p>{stateLicenseNote}</p>
          {licenseHit && (
            <p style={styles.licenseHit}>
              You selected a state where that limit applies. You are still the one preparing this packet.
            </p>
          )}
        </details>
        {savedOrderId && (
          <div style={styles.saveLoud} data-testid="storm-saved-report">
            <p>Save your PDF now. We do not email it.</p>
            <a href={`/storm-claim/ready?order_id=${encodeURIComponent(savedOrderId)}`} style={styles.button}>
              Download the report already on this browser
            </a>
          </div>
        )}

        {error && <p style={styles.error} role="alert">{error}</p>}
        {notice && <p style={styles.notice} role="status">{notice}</p>}
        {!config && !error && <p style={styles.lede}>Loading the form…</p>}

        {config && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <section style={styles.card}>
              <h2 style={styles.h2}>The storm and the house</h2>
              <button type="button" onClick={applyPrefill} style={styles.secondary}>
                {config.prefill.button}
              </button>
              <p style={styles.help}>{config.prefill.note}</p>

              <label style={styles.label} htmlFor="homeownerName">Your name (optional)</label>
              <input id="homeownerName" value={form.homeownerName} onChange={(event) => patch({ homeownerName: event.target.value })} style={styles.input} autoComplete="name" />

              <label style={styles.label} htmlFor="address1">Street address</label>
              <input id="address1" value={form.address1} onChange={(event) => patch({ address1: event.target.value })} style={styles.input} autoComplete="street-address" />

              <label style={styles.label} htmlFor="address2">Apartment or unit (optional)</label>
              <input id="address2" value={form.address2} onChange={(event) => patch({ address2: event.target.value })} style={styles.input} />

              <label style={styles.label} htmlFor="city">City</label>
              <input id="city" value={form.city} onChange={(event) => patch({ city: event.target.value })} style={styles.input} autoComplete="address-level2" />

              <label style={styles.label} htmlFor="state">State</label>
              <select id="state" value={form.state} onChange={(event) => patch({ state: event.target.value })} style={styles.input}>
                <option value="">Choose a state</option>
                {config.states.map((state) => (
                  <option key={state.code} value={state.code}>{state.name}</option>
                ))}
              </select>

              <label style={styles.label} htmlFor="zip">ZIP code</label>
              <input id="zip" value={form.zip} onChange={(event) => patch({ zip: event.target.value })} style={styles.input} inputMode="numeric" autoComplete="postal-code" />

              <label style={styles.label} htmlFor="stormName">Storm name</label>
              <input id="stormName" value={form.stormName} onChange={(event) => patch({ stormName: event.target.value })} style={styles.input} />

              <label style={styles.label} htmlFor="dateOfLoss">Date of loss</label>
              <input id="dateOfLoss" type="date" value={form.dateOfLoss} onChange={(event) => patch({ dateOfLoss: event.target.value })} style={styles.input} />

              <label style={styles.label} htmlFor="insurerName">Insurance company name (optional)</label>
              <input id="insurerName" value={form.insurerName} onChange={(event) => patch({ insurerName: event.target.value })} style={styles.input} />
              <p style={styles.help}>We store this as a label on your PDF. We do not contact them.</p>
            </section>

            <section style={styles.card}>
              <h2 style={styles.h2}>The roof</h2>
              <label style={styles.label} htmlFor="roofType">Roof type</label>
              <select id="roofType" value={form.roofType} onChange={(event) => patch({ roofType: event.target.value })} style={styles.input}>
                <option value="">Choose one</option>
                {config.roofTypes.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>

              <label style={styles.label} htmlFor="roofAgeYears">About how old is the roof, in years?</label>
              <input
                id="roofAgeYears"
                inputMode="numeric"
                value={form.roofAgeUnknown ? '' : form.roofAgeYears}
                disabled={form.roofAgeUnknown}
                onChange={(event) => patch({ roofAgeYears: event.target.value, roofAgeUnknown: false })}
                style={styles.input}
              />
              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={form.roofAgeUnknown}
                  onChange={(event) => patch({ roofAgeUnknown: event.target.checked, roofAgeYears: '' })}
                  style={styles.check}
                />
                <span>I do not know the age</span>
              </label>

              <label style={styles.label} htmlFor="layers">How many layers are on the roof?</label>
              <select id="layers" value={form.layers} onChange={(event) => patch({ layers: event.target.value })} style={styles.input}>
                <option value="">Choose one</option>
                {config.layers.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            </section>

            <section style={styles.card}>
              <h2 style={styles.h2}>What you see</h2>
              <p style={styles.help}>Check every box that matches the damage. This is your description.</p>
              {config.observations.map((option) => (
                <label key={option.id} style={styles.checkRow}>
                  <input
                    type="checkbox"
                    checked={form.observations.includes(option.id)}
                    onChange={() => toggleObservation(option.id)}
                    style={styles.check}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
              <label style={styles.label} htmlFor="seenNotes">Anything else you see</label>
              <textarea id="seenNotes" value={form.seenNotes} onChange={(event) => patch({ seenNotes: event.target.value })} style={styles.textarea} />
            </section>

            <section style={styles.card}>
              <h2 style={styles.h2}>Your measurements</h2>
              <p style={styles.help}>
                Optional. If you fill these in, the PDF labels them as numbers you entered.
                They are not a contractor measure and not an adjuster measure.
              </p>
              <label style={styles.label} htmlFor="squares">About how big is the roof?</label>
              <input
                id="squares"
                inputMode="decimal"
                value={form.squaresUnknown ? '' : form.squares}
                disabled={form.squaresUnknown}
                onChange={(event) => patch({ squares: event.target.value, squaresUnknown: false })}
                style={styles.input}
              />
              <p style={styles.help}>
                Roofers call 100 square feet a square. A one-story house is often about 15 to 30 squares.
                Type a number only if you know it.
              </p>
              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={form.squaresUnknown}
                  onChange={(event) => patch({ squaresUnknown: event.target.checked, squares: '' })}
                  style={styles.check}
                />
                <span>Not sure how big the roof is</span>
              </label>

              <label style={styles.label} htmlFor="stories">Stories</label>
              <select id="stories" value={form.stories} onChange={(event) => patch({ stories: event.target.value })} style={styles.input}>
                {config.stories.map((option) => (
                  <option key={option.id || 'skip'} value={option.id}>{option.label}</option>
                ))}
              </select>

              <label style={styles.label} htmlFor="pitch">How steep is the roof?</label>
              <input
                id="pitch"
                value={form.pitchUnknown ? '' : form.pitch}
                disabled={form.pitchUnknown}
                onChange={(event) => patch({ pitch: event.target.value, pitchUnknown: false })}
                placeholder="Example: 6/12"
                style={styles.input}
              />
              <p style={styles.help}>
                Pitch means steepness. A 4/12 roof rises 4 inches for every 12 inches across. That is a gentle slope.
                A 7/12 roof, or steeper, is a steep roof. Leave this blank if you are not sure.
              </p>
              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={form.pitchUnknown}
                  onChange={(event) => patch({ pitchUnknown: event.target.checked, pitch: '' })}
                  style={styles.check}
                />
                <span>Not sure how steep it is</span>
              </label>

              <label style={styles.label} htmlFor="measurementNotes">Other measurements you took</label>
              <textarea id="measurementNotes" value={form.measurementNotes} onChange={(event) => patch({ measurementNotes: event.target.value })} style={styles.textarea} />
            </section>

            <section style={styles.card}>
              <h2 style={styles.h2}>Photos</h2>
              <p style={styles.help}>
                Add phone photos of the damage. Up to 20. For each one, say where it is and what you see.
                A caption suggestion, when it is offered, comes from your notes. It is not an inspection. You can ignore it.
              </p>
              <label style={styles.label} htmlFor="photos">Add photos from your phone</label>
              <input id="photos" type="file" accept="image/*" multiple onChange={onFiles} style={styles.input} />
              <p style={styles.help}>{photos.length} of 20 photos</p>
              {photos.map((photo, index) => (
                <div key={photo.localId} style={styles.photoCard}>
                  <img src={photo.previewUrl} alt="" style={styles.thumb} />
                  <p style={styles.help}>Photo {index + 1}</p>
                  <label style={styles.label}>Where is this photo?</label>
                  <input value={photo.location} onChange={(event) => updatePhoto(photo.localId, { location: event.target.value })} style={styles.input} placeholder="Front slope, hallway ceiling" />
                  <label style={styles.label}>Caption you want on the PDF</label>
                  <input value={photo.caption} onChange={(event) => updatePhoto(photo.localId, { caption: event.target.value })} style={styles.input} />
                  <label style={styles.label}>Notes</label>
                  <textarea value={photo.notes} onChange={(event) => updatePhoto(photo.localId, { notes: event.target.value })} style={styles.textarea} />
                  {config.captionsAvailable && (
                    <button type="button" onClick={() => suggestCaption(photo)} style={styles.secondary} disabled={Boolean(busy)}>
                      Suggest a caption from my notes
                    </button>
                  )}
                  {photo.suggestion && (
                    <div style={styles.suggestion}>
                      <p style={styles.help}>Suggested from your notes. This is not an inspection. Edit it before you keep it.</p>
                      <p>{photo.suggestion}</p>
                      <button type="button" onClick={() => updatePhoto(photo.localId, { caption: photo.suggestion, suggestion: '' })} style={styles.secondary}>
                        Use this caption
                      </button>
                    </div>
                  )}
                  <button type="button" onClick={() => removePhoto(photo.localId)} style={styles.linkButton}>
                    Remove this photo
                  </button>
                </div>
              ))}
            </section>

            <section style={styles.card} data-section="checkout">
              <h2 style={styles.h2}>Pay and download your report</h2>
              <div style={styles.saveLoud}>
                Save your PDF now. We do not email it. If you leave, open this page again in this same browser to download it.
              </div>
              <div style={styles.disclaimer} data-testid="storm-disclaimer">{disclaimer}</div>
              {price && (
                <div>
                  <p style={styles.price}>{dollars(price.amountCents)}</p>
                  {price.launchPrice ? (
                    <p style={styles.help}>
                      Launch price for the first {price.launchLimit} buyers: {dollars(price.launchAmountCents)}.
                      The regular price is {dollars(price.regularAmountCents)}.
                      {' '}{price.launchRemaining} launch {price.launchRemaining === 1 ? 'price is' : 'prices are'} still open, counting reports already started in the last day.
                    </p>
                  ) : (
                    <p style={styles.help}>
                      The price is {dollars(price.regularAmountCents)}. The {dollars(price.launchAmountCents)} launch price has been used.
                    </p>
                  )}
                </div>
              )}
              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={form.educationConsent}
                  onChange={(event) => patch({ educationConsent: event.target.checked })}
                  style={styles.check}
                />
                <span>
                  I understand this is educational documentation I prepare and send myself.
                  I agree to store this form and these photos so the PDF can be built.
                  BidCheckPro will not file, negotiate, or contact my insurer.
                </span>
              </label>
              {busy && <p style={styles.notice}>{busy}</p>}
              {config.livePayments ? (
                <button type="button" data-testid="storm-pay-card" onClick={() => start('card')} disabled={Boolean(busy)} style={styles.button}>
                  {amountLabel ? `Pay ${amountLabel} with your card` : 'Pay with your card'}
                </button>
              ) : config.mockPay ? (
                <button type="button" data-testid="storm-pay-mock" onClick={() => start('mock')} disabled={Boolean(busy)} style={styles.button}>
                  {amountLabel ? `Get my report — ${amountLabel}` : 'Get my report'}
                </button>
              ) : null}
              <p style={styles.notCards}>
                {config.livePayments
                  ? 'You pay on Stripe\'s card page. We do not see your card number.'
                  : 'Not taking real cards yet'}
              </p>
            </section>
          </form>
        )}

        <p style={styles.help}><a href="/" style={styles.a}>Back to bid review</a></p>
      </div>
    </main>
  );
}

const styles = {
  main: { background: '#eceae3', minHeight: '100vh', color: '#161614', fontFamily: 'system-ui, sans-serif', fontSize: 17, lineHeight: 1.45 },
  wrap: { maxWidth: 640, margin: '0 auto', padding: '24px 16px 48px' },
  kicker: { margin: 0, fontSize: 14, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#5c5a54' },
  h1: { fontSize: 32, lineHeight: 1.15, margin: '8px 0 12px' },
  h2: { fontSize: 22, margin: '0 0 8px' },
  lede: { fontSize: 18, marginTop: 0 },
  disclaimer: { background: '#fff6d8', border: '2px solid #8a5a00', borderRadius: 8, padding: 14, margin: '12px 0', fontSize: 16 },
  details: { background: '#f6f4ee', border: '1px solid #c9c5b8', borderRadius: 8, padding: 12, marginBottom: 16 },
  summary: { fontWeight: 700, cursor: 'pointer' },
  saveLoud: { background: '#8a2b22', color: '#fff', borderRadius: 8, padding: 14, margin: '12px 0', fontSize: 18, fontWeight: 700 },
  notCards: { margin: '10px 0 0', fontSize: 16, fontWeight: 700 },
  licenseHit: { margin: '10px 0 0', fontWeight: 700 },
  card: { background: '#f6f4ee', border: '1px solid #c9c5b8', borderRadius: 8, padding: 16, marginBottom: 16 },
  label: { display: 'block', fontWeight: 700, margin: '14px 0 6px' },
  help: { color: '#3f3d38', fontSize: 15, margin: '6px 0 0' },
  input: { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '12px 10px', font: 'inherit', fontSize: 16, border: '1px solid #8d897c', borderRadius: 6, background: '#fff' },
  textarea: { width: '100%', boxSizing: 'border-box', minHeight: 96, padding: 12, font: 'inherit', fontSize: 16, border: '1px solid #8d897c', borderRadius: 6, background: '#fff' },
  checkRow: { display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0', fontSize: 18 },
  check: { width: 22, height: 22, marginTop: 2, flex: '0 0 auto' },
  button: { display: 'block', width: '100%', minHeight: 52, marginTop: 12, background: '#111', color: '#fff', border: 0, borderRadius: 6, font: 'inherit', fontSize: 18, fontWeight: 700, cursor: 'pointer' },
  buttonDisabled: { display: 'block', width: '100%', minHeight: 52, marginTop: 12, background: '#8d897c', color: '#fff', border: 0, borderRadius: 6, font: 'inherit', fontSize: 18, fontWeight: 700 },
  secondary: { display: 'inline-block', minHeight: 48, marginTop: 8, padding: '10px 14px', background: '#fff', color: '#111', border: '2px solid #111', borderRadius: 6, font: 'inherit', fontWeight: 700, cursor: 'pointer' },
  linkButton: { background: 'transparent', border: 0, color: '#8a2b22', font: 'inherit', fontWeight: 700, padding: '8px 0', cursor: 'pointer' },
  photoCard: { borderTop: '1px solid #c9c5b8', marginTop: 16, paddingTop: 12 },
  thumb: { width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 6, background: '#ddd' },
  suggestion: { background: '#fff', border: '1px solid #c9c5b8', borderRadius: 6, padding: 10, marginTop: 8 },
  price: { fontSize: 36, fontWeight: 800, margin: '8px 0' },
  error: { background: '#f8ece9', color: '#8a2b22', borderRadius: 6, padding: 12, fontWeight: 700 },
  notice: { background: '#fff6d8', borderRadius: 6, padding: 12 },
  a: { color: '#161614', fontWeight: 700 },
};
