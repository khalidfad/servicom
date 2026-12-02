'use strict';

window.eFeedbackFAQ = (() => {
  const cvr = 'https://cvr.inecnigeria.org/Public/getStarted';
  const education = 'https://inecnigeria.org/voters/education?tab=faqs';
  const entries = [
    { title: 'Find my polling unit', pattern: /where (?:can|do|should|will) i (?:vote|cast)|(?:find|locate|check|look up).{0,35}polling (?:unit|station)/i, text: 'Use the INEC Polling Unit Locator. Select your state of registration, LGA or area council, and ward to find the listed polling units.', source: 'https://www.inecnigeria.org/polling-units' },
    { title: 'Replace a lost or damaged PVC', pattern: /(?:lost|missing|damaged|replace|replacement).{0,25}(?:pvc|voter.{0,4}card)|(?:pvc|voter.{0,4}card).{0,25}(?:lost|damaged|replacement)/i, text: 'The INEC voter registration portal provides a replacement request for lost or damaged Permanent Voter Cards. Open the portal and choose the replacement service.', source: cvr },
    { title: 'Transfer my registration', pattern: /\btransfer\b|(?:change|move).{0,24}(?:polling unit|registration)/i, text: 'Use the voter transfer service on the INEC registration portal to request a move to another polling unit. Check your request progress on the official portal.', source: cvr },
    { title: 'Register to vote', pattern: /(?:how|where|can|first time|new voter).{0,30}register|register to vote|voter registration|first.time registration/i, text: 'Start at the INEC Continuous Voter Registration portal and select the new voter service. Follow the portal’s instructions for any biometric appointment and check INEC for current registration dates.', source: cvr },
    { title: 'Check PVC collection', pattern: /collect.{0,25}(?:pvc|card)|(?:pvc|card).{0,25}collection/i, text: 'Check PVC status and collection information on the INEC Continuous Voter Registration portal. Confirm the applicable collection location and schedule with INEC.', source: 'https://cvr.inecnigeria.org/' },
    { title: 'What to bring to vote', pattern: /what (?:do|should|must) i bring|what to bring|bring.{0,24}(?:vote|voting|pvc)/i, text: 'INEC’s voter guidance says to bring your physical Permanent Voter Card to your assigned polling unit. Consult the official voter guide for accreditation and election-day procedures.', source: education },
  ];
  function isUrgent(text) {
    return /\b(?:urgent|emergency|immediate danger|intimidat\w*|threat\w*|attack\w*|violence|violent|gun\w*|shoot\w*|weapon\w*|injur\w*|assault\w*|kidnap\w*|brib\w*|ballot snatch\w*)\b/i.test(text);
  }
  function wantsAgent(text) {
    return /\b(?:human|agent|representative|real person|speak to someone|talk to someone)\b/i.test(text);
  }
  const aliases = [
    /\b(?:my polling (?:unit|station)|voting (?:place|location)|where to vote)\b/i,
    /\b(?:lost my (?:pvc|card)|new copy of my (?:pvc|voter card)|reissue|misplaced my (?:pvc|voter card))\b/i,
    /\b(?:moved house|relocated|update my polling (?:unit|station))\b/i,
    /\b(?:get a voter(?:'s)? card|how (?:do|can) i (?:get|obtain|apply for) (?:a |my )?pvc|sign up to vote|new voter|registration centre)\b/i,
    /\b(?:pick up my (?:pvc|card)|pvc (?:pickup|pick.up|status)|is my pvc ready)\b/i,
    /\b(?:what (?:identification|documents|id)|need (?:my |a )?pvc to vote|do i need (?:my |a )?(?:card|pvc))\b/i,
  ];

  function match(text, previous = []) {
    const normalized = text.normalize('NFKC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
    const exact = entries.filter((entry) => entry.pattern.test(normalized));
    if (exact.length) return exact;
    const inferred = entries.filter((_, index) => aliases[index].test(normalized));
    if (inferred.length === 1) return inferred;
    if (/^(?:where|how|what next|what do i do next)[?.! ]*$/i.test(normalized)) {
      const lastAnswer = previous.findLast((item) => item.role === 'assistant');
      return entries.filter((entry) => entry.text === lastAnswer?.text);
    }
    return [];
  }

  return { entries, isUrgent, wantsAgent, match };
})();
