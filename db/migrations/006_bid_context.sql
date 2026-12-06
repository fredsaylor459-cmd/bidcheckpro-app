-- Job ZIP and the trade the buyer picked, kept with the consented bid
-- so the paid review and the email use the same checks as the preview.

ALTER TABLE fulfillment_bids
  ADD COLUMN job_zip text,
  ADD COLUMN trade text;
