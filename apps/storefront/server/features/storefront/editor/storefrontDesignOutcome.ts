export function storefrontDesignOutcome(run: any): 'WAITING' | 'FAILED' | 'VERIFIED' | 'DRAFT' {
  if (['failed', 'cancelled', 'canceled', 'incomplete', 'budget_exceeded'].includes(run?.status)) return 'FAILED'
  if (run?.status !== 'completed') return 'WAITING'
  const result = run.runtimeResult
  const proof = result?.designValidation
  // Historical proofs remain readable; v3 replaces paid reviews with layout/coverage.
  const commercePassed = [390, 1440].every(width => proof?.commerceChecks?.some((check: any) => check.width === width && check.passed === true))
  if (proof?.partial === true) {
    return ['budget_limit', 'quick_setup'].includes(proof.reason) && commercePassed && result.codeChanged === true
      && result.savedSha && result.savedSha !== result.beforeSha ? 'DRAFT' : 'FAILED'
  }
  const visual = proof?.designChecks?.visualInspection
  const visualRoutes = ['/', '/login', '/cart', '/wishlist', '/checkout', '/account/profile']
  if (proof?.checks?.some((check: any) => check.route === '/register')) visualRoutes.push('/register')
  const visualPassed = visual?.passed === true && Number.isInteger(visual.correctionPasses) && visual.correctionPasses >= 1 && visual.correctionPasses <= 2
    && visual.maxCorrectionPasses === 2 && Array.isArray(visual.findings) && !visual.findings.some((item: any) => item.severity === 'blocking')
    && Array.isArray(visual.reviewed) && visualRoutes.every(route => [390, 1440].every(width => visual.reviewed.includes(`${route}@${width}`)))
  const v3Passed = [3, 4].includes(proof?.version) && commercePassed
    && (proof.version !== 4 || visualPassed)
    && proof.designChecks?.passed === true && proof.designChecks.compiled === true
    && proof.designChecks.mode === 'deterministic-layout-and-coverage'
    && proof.coverage?.passed === true && proof.coverage.total > 0 && proof.coverage.verified === proof.coverage.total
  const gatesPassed = v3Passed || proof?.version === 1 || (proof?.version === 2
    && [390, 1440].every(width => proof.commerceChecks?.some((check: any) => check.width === width && check.passed === true))
    && proof.visualReview?.passed === true
    && ['brand', 'hierarchy', 'typography', 'spacing', 'consistency', 'responsive', 'usability'].every(key =>
      Number.isInteger(proof.visualReview.scores?.[key]) && proof.visualReview.scores[key] >= 4 && proof.visualReview.scores[key] <= 5)
    && Array.isArray(proof.visualReview.findings) && !proof.visualReview.findings.some((item: any) => item.severity === 'blocking'))
  return result?.codeChanged === true && result.savedSha && result.savedSha !== result.beforeSha
    && gatesPassed && proof.passed === true && proof.skill === '.agents/skills/storefront-design/SKILL.md'
    && proof.sourceFiles?.some((file: string) => file.startsWith('src/'))
    && proof.checks?.some((check: any) => check.width === 390)
    && proof.checks?.some((check: any) => check.width === 1440)
    ? 'VERIFIED' : 'FAILED'
}
