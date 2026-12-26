// onKeyDown of a button: a held key repeats its click, one press is one order.
export function sansRepetition(e) {
  if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
}
