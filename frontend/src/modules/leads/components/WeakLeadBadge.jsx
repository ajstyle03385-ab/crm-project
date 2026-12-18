// "Weak lead" mark from the server's reasons (Audience Network, Cold, filled too fast, sent again).
// Compact: a small pill with the reasons on hover; full: the reasons written out.
function WeakLeadBadge({ reasons, full = false }) {
  if (!reasons?.length) return null
  if (!full) return <span className="crm-weak-badge" title={reasons.join('\n')}>⚠ Weak lead</span>
  return (
    <div className="crm-weak-box" role="note">
      <p className="font-bold">⚠ Weak lead — call the stronger leads first</p>
      <ul className="mt-1 list-disc pl-5">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
    </div>
  )
}

export default WeakLeadBadge
