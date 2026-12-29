// The line on an older model that can use something new (app/upgrades.mjs): "Update with Claude" or "Not now".
const post = (url, body) => fetch(url, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
export function createUpgradeLine({ el, esc, toast, onClaude, onSetup }) {
  let at = null, offer = null; const sent = new Map();   // sent: model -> the offer handed to Claude, until the model no longer needs it
  const draw = (title, text, ...buttons) => { el.innerHTML = `<div class="t"><b>${esc(title)}</b><span>${esc(text)}</span></div>${buttons.join('')}`; el.hidden = false; };
  const button = (act, name, go) => `<button class="hbtn${go ? ' go' : ''}" data-act="${act}">${name}</button>`;
  const drawSent = () => draw('Sent to Claude', 'You can follow it in Claude Code. Claude starts when it is free.', button('claude', 'Go to Claude'), button('close', 'Close'));
  async function check(path) {
    at = path; const o = path ? await fetch(`/api/upgrade?path=${encodeURIComponent(path)}`).then(r => r.json()).catch(() => null) : null;
    if (at !== path) return;   // another model was opened meanwhile
    offer = o?.id ? o : null; if (sent.has(path) && sent.get(path) !== offer?.id) sent.delete(path);
    if (!offer) el.hidden = true;
    else if (sent.has(path)) { if (el.hidden) return; drawSent(); }
    else draw(offer.title, offer.text, button('go', 'Update with Claude', true), button('no', 'Not now'));
  }
  el.onclick = async e => {
    const b = e.target.closest('[data-act]'), path = at, o = offer; if (!b || !o) return;
    const act = b.dataset.act;
    if (act === 'claude') return onClaude();
    if (act === 'close') { el.hidden = true; return; }
    if (act === 'no') { el.hidden = true; await post('/api/upgrade', { path, id: o.id, act: 'no' }).catch(() => {}); if (at === path) check(path); return; }
    if (act === 'copy') return navigator.clipboard.writeText(o.request).then(() => { toast('Copied: paste it into Claude Code and press Enter', 7000); onClaude(); }, () => toast('Could not copy the request'));
    b.disabled = true; const r = await post('/api/upgrade', { path, id: o.id, act: 'go' }).catch(() => ({}));
    if (r.how === 'setup') onSetup();
    if (r.how === 'sent' || r.how === 'started') sent.set(path, o.id);
    if (at !== path) return;
    if (sent.has(path)) drawSent();
    else if (r.how === 'copy') draw('Claude Code cannot take this by itself', 'Copy the request and paste it there. After a restart of Claude Code one click is enough.', button('copy', 'Copy and go to Claude', true), button('no', 'Not now'));
    else { b.disabled = false; if (r.how !== 'setup') toast('Could not reach Claude Code: try again'); }
  };
  return { check, hide() { at = null; el.hidden = true; } };
}
