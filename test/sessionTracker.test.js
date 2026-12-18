'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { updateSession, getSession, recordMatchResult, resetSession } = require('../sessionTracker');
const { createNormalMmrConfirmationState, reconcileTrackerMmr } = require('../mmrConfirmation');
const { createMatchLifecycleState, observeMatch, consumePostMatch } = require('../matchLifecycle');

function mode(mmr) {
  return { id: 13, name: 'Ranked Standard 3v3', mmr };
}

test('normal MMR oscillations during matches do not create extra results', () => {
  resetSession();
  const lifecycle = createMatchLifecycleState();
  const candidates = createNormalMmrConfirmationState();
  let displayed = [mode(978)];
  updateSession(displayed);

  function normal(mmr) {
    const accepted = reconcileTrackerMmr([mode(mmr)], displayed, { candidates });
    displayed = accepted.modes;
    updateSession(displayed, { countResults: !lifecycle.activeMatchSeen });
  }

  function finish(guid, mmr) {
    assert.equal(consumePostMatch(lifecycle, { MatchGuid: guid }), true);
    displayed = reconcileTrackerMmr([mode(mmr)], displayed, { allowChanges: true, candidates }).modes;
    updateSession(displayed);
  }

  observeMatch(lifecycle, { MatchGuid: 'one' });
  finish('one', 987);
  observeMatch(lifecycle, { MatchGuid: 'two' });
  finish('two', 995);

  observeMatch(lifecycle, { MatchGuid: 'three' });
  normal(987);
  normal(987); // Confirmed by Tracker.gg, but still inside the match.
  normal(995);
  normal(995);
  assert.deepEqual(getSession(), { wins: 2, losses: 0 });
  finish('three', 1004);

  observeMatch(lifecycle, { MatchGuid: 'four' });
  normal(995);
  normal(995);
  assert.deepEqual(getSession(), { wins: 3, losses: 0 });
  finish('four', 1013);

  assert.equal(displayed[0].mmr, 1013);
  assert.deepEqual(getSession(), { wins: 4, losses: 0 });
  resetSession();
});

test('normal MMR fallback still counts a result when no match is active', () => {
  resetSession();
  updateSession([mode(978)]);
  updateSession([mode(987)]);
  assert.deepEqual(getSession(), { wins: 1, losses: 0 });
  resetSession();
});

test('quiet MMR changes preserve local results and advance the fallback baseline', () => {
  resetSession();
  updateSession([mode(978)], { inferResults: false });
  recordMatchResult('win');
  updateSession([mode(996)], { inferResults: false });
  updateSession([mode(988)], { inferResults: false });
  assert.deepEqual(getSession(), { wins: 1, losses: 0 });

  updateSession([mode(988)]);
  assert.deepEqual(getSession(), { wins: 1, losses: 0 });
  updateSession([mode(995)]);
  assert.deepEqual(getSession(), { wins: 2, losses: 0 });
  resetSession();
});
