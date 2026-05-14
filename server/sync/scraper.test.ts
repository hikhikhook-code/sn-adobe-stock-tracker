import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseMetricsFromText, summarizeForLog } from './scraper';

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
