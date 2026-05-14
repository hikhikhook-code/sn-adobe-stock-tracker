import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseLastUploadDate, parseMetricsFromText, summarizeForLog } from './scraper';

describe('parseMetricsFromText', () => {
  it('extracts portfolio, balance, earnings, downloads, pending and limits', () => {
    const sample = `
      Welcome back, Jane!
      Portfolio Size: 1,245
      Pending Review: 12
      Approved: 1,200
      Rejected: 33
      Current Balance: $245.67
      Total Earnings: $5,890.45
      Total Downloads: 8,432
      Submission Limit: 100
      Uploads Remaining: 25
    `;
    const m = parseMetricsFromText(sample);
    assert.equal(m.portfolio_count, 1245);
    assert.equal(m.pending_count, 12);
    assert.equal(m.approved_count, 1200);
    assert.equal(m.rejected_count, 33);
    assert.equal(m.balance, 245.67);
    assert.equal(m.earnings, 5890.45);
    assert.equal(m.downloads, 8432);
    assert.equal(m.detected_limit, 100);
    assert.equal(m.remaining_limit, 25);
  });

  it('returns nulls for absent metrics', () => {
    const m = parseMetricsFromText('there are no numbers here');
    assert.equal(m.portfolio_count, null);
    assert.equal(m.balance, null);
    assert.equal(m.earnings, null);
  });

  it('summarizeForLog reflects present metrics', () => {
    const m = parseMetricsFromText('Portfolio: 10\nBalance: $5');
    const s = summarizeForLog(m);
    assert.match(s, /portfolio=10/);
    assert.match(s, /balance=5/);
  });

  it('summarizeForLog handles nulls', () => {
    assert.equal(summarizeForLog(null), 'no metrics');
  });
});

describe('parseLastUploadDate', () => {
  // Anchor "now" so relative dates are deterministic.
  const NOW = new Date('2026-05-14T12:00:00Z');

  it('parses ISO YYYY-MM-DD after a "Last submitted" label', () => {
    assert.equal(
      parseLastUploadDate('Last submitted: 2026-01-05', NOW),
      '2026-01-05',
    );
  });

  it('parses YYYY/MM/DD after a "Last upload" label', () => {
    assert.equal(
      parseLastUploadDate('Last upload 2026/03/09 - 24 files', NOW),
      '2026-03-09',
    );
  });

  it('parses "N days ago" relative dates', () => {
    assert.equal(
      parseLastUploadDate('Last uploaded 3 days ago', NOW),
      '2026-05-11',
    );
  });

  it('parses "yesterday" and "today"', () => {
    assert.equal(parseLastUploadDate('Last submitted yesterday', NOW), '2026-05-13');
    assert.equal(parseLastUploadDate('Last submitted today', NOW), '2026-05-14');
  });

  it('parses "Month D, YYYY" English dates', () => {
    assert.equal(
      parseLastUploadDate('Last submitted: January 5, 2026', NOW),
      '2026-01-05',
    );
    assert.equal(
      parseLastUploadDate('Most recent submission Jan 5 2026', NOW),
      '2026-01-05',
    );
  });

  it('parses "D Mon YYYY" day-first English dates', () => {
    assert.equal(
      parseLastUploadDate('Last upload: 5 Jan 2026', NOW),
      '2026-01-05',
    );
    assert.equal(
      parseLastUploadDate('Last submitted 21 February 2026', NOW),
      '2026-02-21',
    );
  });

  it('returns null when no last-upload label is present', () => {
    assert.equal(parseLastUploadDate('Portfolio Size: 1,245', NOW), null);
  });

  it('returns null when the label is present but the value is unparseable', () => {
    assert.equal(parseLastUploadDate('Last submitted: a long time ago', NOW), null);
  });
});
