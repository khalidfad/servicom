'use strict';

window.eFeedbackFAQ = (() => {
  const cvr = 'https://cvr.inecnigeria.org/Public/getStarted';
  const education = 'https://inecnigeria.org/voters/education?tab=faqs';
  const entries = [
    { title: 'Find my polling unit', pattern: /where (?:can|do|should|will) i (?:vote|cast)|(?:find|locate|check|look up).{0,35}polling (?:unit|station)/i, text: 'You can look up your polling unit using the INEC link below. Choose the state where you registered, then your local government area and ward.', source: 'https://www.inecnigeria.org/polling-units' },
    { title: 'Replace a lost or damaged PVC', pattern: /(?:lost|missing|damaged|replace|replacement).{0,25}(?:pvc|voter.{0,4}card)|(?:pvc|voter.{0,4}card).{0,25}(?:lost|damaged|replacement)/i, text: 'If your PVC is lost or damaged, you can request a replacement. Open the INEC link below and choose the PVC replacement option.', source: cvr },
    { title: 'Transfer my registration', pattern: /\btransfer\b|(?:change|move).{0,24}(?:polling unit|registration)/i, text: 'If you’ve moved, you can ask INEC to transfer your registration to another polling unit. Open the link below and choose the voter transfer option.', source: cvr },
    { title: 'Register to vote', pattern: /(?:how|where|can|first time|new voter).{0,30}register|register to vote|voter registration|first.time registration/i, text: 'Start with the new voter option on the INEC registration portal below. It’ll tell you what to do next and whether you need a biometric appointment.', source: cvr },
    { title: 'Check PVC collection', pattern: /collect.{0,25}(?:pvc|card)|(?:pvc|card).{0,25}collection/i, text: 'You can check whether your PVC is ready and where to pick it up on the INEC portal below. Check the collection hours before you go.', source: 'https://cvr.inecnigeria.org/' },
    { title: 'What to bring to vote', pattern: /what (?:do|should|must) i bring|what to bring|bring.{0,24}(?:vote|voting|pvc)/i, text: 'Bring your physical Permanent Voter Card (PVC) to your assigned polling unit. The INEC guide below explains what happens when you arrive.', source: education },
    { title: 'Track a submission', pattern: /\b(?:track|status|update|check progress)\b.{0,45}\b(?:report|enquir(?:y|ies)|complaint|submission|reference)\b|\b(?:report|enquiry|complaint|submission)\b.{0,30}\b(?:progress|status|reply)\b/i, text: 'Tap Track at the bottom of e-Feedback, then enter the reference from your receipt. You’ll see your report’s status and any reply from Servicom.' },
    { title: 'Find a forgotten reference', pattern: /\b(?:forgot|lost|find|recover|retrieve|remember)\b.{0,45}\b(?:reference|(?:enquiry|report|complaint|tracking) (?:id|number|code))\b/i, text: 'If you submitted on this browser, tap Track and check Recent references. If it’s missing, try the browser you used to submit or tap Talk to a human agent.' },
    { title: 'Submit a complaint', pattern: /\b(?:make|lodge|submit|file|send)\b.{0,30}\b(?:complaint|a report)\b|\breport (?:an? )?(?:issue|problem)\b/i, text: 'On the e-Feedback home screen, select Submit a complaint, choose the topic and location, then describe what happened. Keep your reference to check the progress later.' },
  ];
  function isUrgent(text) {
    return /\b(?:urgent|emergency|immediate danger|intimidat\w*|threat\w*|attack\w*|violence|violent|gun\w*|shoot\w*|weapon\w*|injur\w*|assault\w*|kidnap\w*|brib\w*|ballot snatch\w*)\b/i.test(text);
  }
  function wantsAgent(text) {
    return /\b(?:talk|speak|connect|transfer|hand (?:me )?over|get me)\b.{0,40}\b(?:human|agent|representative|(?:real )?person|someone)\b|\b(?:want|need|request)\b.{0,24}\b(?:human|(?:support )?agent|representative|real person)\b|^(?:human(?: agent)?|(?:support )?agent|representative)[\s.!?]*$/i.test(text);
  }
  const aliases = [
    /\b(?:my polling (?:unit|station)|voting (?:place|location)|where to vote)\b/i,
    /\b(?:lost my (?:pvc|card)|new copy of my (?:pvc|voter card)|reissue|misplaced my (?:pvc|voter card))\b/i,
    /\b(?:moved house|relocated|update my polling (?:unit|station))\b/i,
    /\b(?:get a voter(?:'s)? card|how (?:do|can) i (?:get|obtain|apply for) (?:a |my )?pvc|sign up to vote|new voter|registration centre)\b/i,
    /\b(?:pick up my (?:pvc|card)|pvc (?:pickup|pick.up|status)|is my pvc ready)\b/i,
    /\b(?:what (?:identification|documents|id)|need (?:my |a )?pvc to vote|do i need (?:my |a )?(?:card|pvc))\b/i,
  ];

  function clarify(text) {
    if (/\b(?:pvc|voter.{0,4}card)\b/i.test(text)) return 'Are you applying for a PVC for the first time, checking collection, or replacing a lost or damaged card?';
    if (/\b(?:polling|accreditation|voting)\b/i.test(text)) return 'Are you trying to find your polling unit, transfer your registration, or check what to bring to vote?';
    return 'I’m not sure I’ve understood. Are you asking about voting, or about a report you sent through e-Feedback?';
  }

  function match(text, previous = []) {
    const normalized = text.normalize('NFKC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
    const exact = entries.filter((entry) => entry.pattern.test(normalized));
    if (exact.length) return exact.slice(0, 3);
    if (/^(?:where|how) (?:is|can i find) (?:my )?(?:polling (?:unit|station)|voting place)\b/i.test(normalized)) return [entries[0]];
    if (/\b(?:stolen|misplaced|cannot find|can't find)\b.{0,30}\b(?:pvc|(?:my |voter )card)\b/i.test(normalized)) return [entries[1]];
    const inferred = entries.filter((_, index) => aliases[index]?.test(normalized));
    if (inferred.length === 1) return inferred;
    const earlierQuestion = [...previous].reverse().find((item) => item.role === 'voter')?.text || '';
    if (/\b(?:pvc|voter.{0,4}card)\b/i.test(earlierQuestion)) {
      if (/^(?:collect(?:ion)?|pick(?: |-)up|checking collection)[?.! ]*$/i.test(normalized)) return [entries[4]];
      if (/^(?:replace(?:ment)?|lost|damaged)[?.! ]*$/i.test(normalized)) return [entries[1]];
      if (/^(?:first time|register|registration|apply)[?.! ]*$/i.test(normalized)) return [entries[3]];
    }
    return [];
  }

  function conversationalReply(text, previous) {
    const normalized = text.trim().replace(/[‘’]/g, "'");
    const lastAnswer = [...previous].reverse().find((item) => item.role === 'assistant');
    if (/^(?:hi|hello|hey|good morning|good afternoon|good evening)(?:[, ]+(?:there|please))?[!. ]*$/i.test(normalized)) {
      return { text: lastAnswer ? 'Hi again! What else can I help you with?' : 'Hi! What can I help you with?' };
    }
    if (/^(?:thanks(?: so much)?|thank you(?: very much)?|cheers)(?:[, ]+(?:that helped|got it))?[!. ]*$/i.test(normalized)) {
      return { text: 'You’re welcome. Anything else I can help with?' };
    }
    if (/^(?:what can you do|what can you help (?:me )?with|can you help me|i need help)[?.! ]*$/i.test(normalized)) {
      return { text: 'I can help you work out where to vote, what to do about your PVC, or how to track a report. What are you trying to do?' };
    }
    if (/^(?:where|which link|send (?:me )?the link|can i have the link)[?.! ]*$/i.test(normalized) && lastAnswer?.source) {
      return { text: 'Here’s the official INEC page for that.', source: lastAnswer.source };
    }
    if (/^(?:that didn.t help|i (?:still )?don.t understand|can you explain)[?.! ]*$/i.test(normalized)) {
      return { text: 'Sorry that wasn’t clear. Which part should I explain? If you’d rather talk it through with someone, choose Talk to a human agent.' };
    }
    return null;
  }

  return { entries, isUrgent, wantsAgent, match, clarify, conversationalReply };
})();
