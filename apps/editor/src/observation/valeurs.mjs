// The text of the value of a variable, made where the program runs.
export const VALEURS_MAX = 4;

// Defines _texte(v), 48 characters at most. No code of the program runs: the type is compared
// exactly, never with isinstance, and anything else than these types is only named.
export const CODE_VALEURS = String.raw`def _un(v):
    t = type(v)
    coupe = False
    if t is str or t is bytes:
        coupe = len(v) > 40
        r = repr(v[:40])
    elif t is float or t is bool or v is None or (t is int and -(1 << 64) <= v <= 1 << 64):
        r = repr(v)
    else:
        r = '<%s>' % t.__name__
    if coupe:
        return r[:min(47, len(r) - 1)] + '…'
    return r if len(r) <= 48 else r[:47] + '…'

def _texte(v):
    t = type(v)
    if t is dict or t is bytearray:
        return '<%s, %d>' % (t.__name__, len(v))
    if t is not list and t is not tuple:
        return _un(v)
    r = ', '.join([_un(x) for x in v[:8]])
    if len(v) > 8:
        r += ', …'
    elif t is tuple and len(v) == 1:
        r += ','
    r = ('[%s]' if t is list else '(%s)') % r
    return r if len(r) <= 48 else r[:47] + '…'
`;
