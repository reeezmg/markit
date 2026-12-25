import assert from 'node:assert/strict'
import { test } from 'node:test'
import { storefrontDesignOutcome } from '../apps/storefront/server/features/storefront/editor/storefrontDesignOutcome'

const verified = () => ({ status: 'completed', runtimeResult: {
  codeChanged: true, beforeSha: 'starter', savedSha: 'designed', designValidation: {
    version: 1, passed: true, skill: '.agents/skills/storefront-design/SKILL.md', sourceFiles: ['src/style.css'], checks: [{ width: 390 }, { width: 1440 }],
  },
} })
test('old completed no-op runs are failed rather than ready', () => {
  assert.equal(storefrontDesignOutcome({ status: 'completed', runtimeResult: { codeChanged: false, savedSha: 'starter', beforeSha: 'starter' } }), 'FAILED')
})
test('only saved, applied and responsive-verified designs are eligible for ready', () => {
  assert.equal(storefrontDesignOutcome(verified()), 'VERIFIED')
  const missingSkill = verified(); missingSkill.runtimeResult.designValidation.skill = 'missing'
  assert.equal(storefrontDesignOutcome(missingSkill), 'FAILED')
  const noResponsiveCheck = verified(); noResponsiveCheck.runtimeResult.designValidation.checks = [{ width: 1440 }]
  assert.equal(storefrontDesignOutcome(noResponsiveCheck), 'FAILED')
  const notSaved = verified(); notSaved.runtimeResult.savedSha = 'starter'
  assert.equal(storefrontDesignOutcome(notSaved), 'FAILED')
})
test('running and queued work waits; stopped/failed work is retryable', () => {
  for (const status of ['queued', 'in_progress', 'requires_action']) assert.equal(storefrontDesignOutcome({ status }), 'WAITING')
  for (const status of ['failed', 'cancelled', 'canceled', 'incomplete']) assert.equal(storefrontDesignOutcome({ status }), 'FAILED')
})

test('a saved budget draft can open only after both shopping checks pass', () => {
  const result = verified()
  const proof = { partial: true, reason: 'budget_limit', commerceChecks: [{ width: 390, passed: true }, { width: 1440, passed: true }] }
  const run = { ...result, runtimeResult: { ...result.runtimeResult, designValidation: proof } }
  assert.equal(storefrontDesignOutcome(run), 'DRAFT')
  assert.equal(storefrontDesignOutcome({ ...run, runtimeResult: { ...run.runtimeResult, savedSha: 'starter' } }), 'FAILED')
  proof.commerceChecks.pop()
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
})


test('v2 requires passing commerce and independent visual evidence', () => {
  const run: any = verified()
  const proof = run.runtimeResult.designValidation
  proof.version = 2
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
  proof.commerceChecks = [{ width: 390, passed: true }, { width: 1440, passed: true }]
  proof.visualReview = { passed: true, scores: Object.fromEntries(['brand', 'hierarchy', 'typography', 'spacing', 'consistency', 'responsive', 'usability'].map(key => [key, 4])), findings: [] }
  assert.equal(storefrontDesignOutcome(run), 'VERIFIED')
  proof.visualReview.scores.responsive = 2
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
  proof.visualReview.scores.responsive = 4
  proof.visualReview.findings.push({ severity: 'blocking', detail: 'Checkout CTA is clipped' })
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
})

test('v3 requires compiled layout, complete coverage and reusable commerce checks without paid review', () => {
  const run: any = verified()
  const proof = run.runtimeResult.designValidation
  proof.version = 3
  proof.commerceChecks = [{ width: 390, passed: true }, { width: 1440, passed: true }]
  proof.designChecks = { passed: true, compiled: true, mode: 'deterministic-layout-and-coverage', automatedAiReview: false }
  proof.coverage = { passed: true, total: 30, verified: 30 }
  assert.equal(storefrontDesignOutcome(run), 'VERIFIED')
  proof.coverage.verified--
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
  proof.coverage.verified++
  proof.designChecks.compiled = false
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
})

test('v4 additionally requires inspection of every requested page and at most two design corrections', () => {
  const run: any = verified()
  const proof = run.runtimeResult.designValidation
  proof.version = 4
  proof.commerceChecks = [{ width: 390, passed: true }, { width: 1440, passed: true }]
  proof.coverage = { passed: true, total: 30, verified: 30 }
  proof.designChecks = { passed: true, compiled: true, mode: 'deterministic-layout-and-coverage' }
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
  const visual = { passed: true, correctionPasses: 2, maxCorrectionPasses: 2, findings: [],
    reviewed: ['/', '/login', '/cart', '/wishlist', '/checkout', '/account/profile'].flatMap(route => [390, 1440].map(width => `${route}@${width}`)) }
  proof.designChecks.visualInspection = visual
  assert.equal(storefrontDesignOutcome(run), 'VERIFIED')
  visual.correctionPasses = 3
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
  visual.correctionPasses = 2
  visual.reviewed.pop()
  assert.equal(storefrontDesignOutcome(run), 'FAILED')
})
