// Turns the qualifying answers into a simple priority for the sales team.
// Hot: ready to buy within ~3 months with a budget above the lowest band.
// Cold: only exploring. Everything else: Warm.
export function scoreLead({ budgetIndex, timelineIndex, timelineCount = 4 }) {
  if (timelineIndex === timelineCount - 1) return 'Cold'
  if (timelineIndex <= 1 && budgetIndex >= 1) return 'Hot'
  return 'Warm'
}

export const qualityLabel = { Hot: '🔥 Hot', Warm: 'Warm', Cold: 'Cold' }

export function optionsFor(question, interest) {
  if (question.options) return question.options
  return question.byInterest?.[interest] || question.byInterest?.default || []
}
