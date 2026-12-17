// Fallback lock between tabs, used only when navigator.locks (Web Locks) does
// not exist: only one tab at a time may edit a given project; the others are
// read-only. Tabs talk over a BroadcastChannel. Limits: a tab killed without
// 'pagehide' never says 'ferme' (the other one stays read-only until reloaded),
// and a frozen tab does not answer 'ouvre'. Web Locks (verrouWeb.mjs) has neither.
//
// Message: { type: 'ouvre' | 'present' | 'ferme', ongletId, projetId, depuis }
// - 'ouvre'   : a tab announces it holds a project (the others answer 'present');
// - 'present' : answer of a tab that already holds a project;
// - 'ferme'   : the tab leaves.
// The holder is the tab that opened the project first (`depuis`, then the id).

export const NOM_CANAL = 'steami-editeur';

// Pure. `messages` is every message heard so far (own ones included). Returns
// { lectureSeule, titulaire }: the holder among the tabs on the same project as
// `monId`, and whether `monId` is not it.
export function arbitrerOnglets(messages, monId) {
  const dernier = new Map();
  for (const m of messages) dernier.set(m.ongletId, m);
  const moi = dernier.get(monId);
  if (!moi || moi.type === 'ferme') return { lectureSeule: false, titulaire: monId };
  let titulaire = moi;
  for (const m of dernier.values()) {
    if (m.type === 'ferme' || m.projetId !== moi.projetId) continue;
    if (
      m.depuis < titulaire.depuis ||
      (m.depuis === titulaire.depuis && m.ongletId < titulaire.ongletId)
    ) {
      titulaire = m;
    }
  }
  return { lectureSeule: titulaire.ongletId !== monId, titulaire: titulaire.ongletId };
}

// Wires arbitrerOnglets to a channel. `surChangement(lectureSeule)` is called
// each time the answer changes, and once at the start. Returns { fermer }.
export function creerVerrou({
  projetId,
  ongletId = globalThis.crypto.randomUUID(),
  depuis = Date.now(),
  surChangement,
  CanalImpl = globalThis.BroadcastChannel,
}) {
  if (!CanalImpl) {
    // No BroadcastChannel (very old browser): no lock, the tab edits.
    surChangement(false);
    return { fermer() {} };
  }
  const canal = new CanalImpl(NOM_CANAL);
  const messages = [];
  const moi = { ongletId, projetId, depuis };
  let lectureSeule = false;
  let ferme = false;

  const envoyer = (type) => canal.postMessage({ type, ...moi });
  const recalculer = () => {
    const suivant = arbitrerOnglets(messages, ongletId).lectureSeule;
    if (suivant !== lectureSeule) {
      lectureSeule = suivant;
      surChangement(lectureSeule);
    }
  };

  messages.push({ type: 'ouvre', ...moi });
  canal.onmessage = ({ data }) => {
    if (ferme || !data || data.ongletId === ongletId) return;
    if (!['ouvre', 'present', 'ferme'].includes(data.type)) return;
    messages.push(data);
    // A newcomer asks who is there: answer, so it hears about this tab.
    if (data.type === 'ouvre') envoyer('present');
    recalculer();
  };
  surChangement(false);
  envoyer('ouvre');

  return {
    fermer() {
      if (ferme) return;
      ferme = true;
      envoyer('ferme');
      canal.close();
    },
  };
}
