// What a newer version of the app can do better than code that an older model carries: found by reading its model.js, told
// to Claude once per model (server.mjs), and never changed without the user's yes. A new entry needs an id that stays the
// same, what to look for, and what Claude should offer. Look for the old code itself, not for a version number: a model may
// be opened again months later, or come from someone else.
import fs from 'node:fs';
import path from 'node:path';

export const UPGRADES = [
  { id: 'section', since: '0.2.18',
    old: code => /\bclippingPlanes\b/.test(code) && /\bslider\s*\(/.test(code),
    tell: 'It has its own section cut (clipping planes moved by sliders). The app has a Section button that cuts any model along X, Y or Z and fills the cut faces, but it cannot fill parts that carry clipping planes of their own. '
      + 'Offer to remove the model\'s section sliders, their planes, clipping(true) and any code that draws the cut faces. Keep sliders and planes that do something else. Say what is lost: the Section button makes one cut at a time.' },
  { id: 'moving-parts', since: '0.2.21',
    old: code => /(?<!in|out)door|drawer|hatch|shutter|wardrobe|cupboard|fridge/i.test(code) && !/\b(hinge|slide)\s*\(/.test(code),
    tell: 'It seems to have doors, drawers or the like that stand still, or that open with a toggle of its own. The user can open parts by hand now: draw the part shut, in a group of its own, and call hinge(key, name, part, { at, axis, open }) or slide(key, name, part, { axis, open }) (see the 3d-viewainius skill). '
      + 'Read the model first: this was found by a word in the code. Offer it only if there really is something that opens, and then remove the toggle and onFrame code that moved it.' },
  { id: 'timeline', since: '0.2.31',
    old: code => /\bonFrame\s*\(/.test(code) && /\btoggle\s*\(\s*['"][\w-]*play/i.test(code) && !/\btimeline\s*\(/.test(code),
    tell: 'It plays something with a toggle of its own. When that is a story with a start and an end (a storm, a day), the app can show it on a timeline: a tile with play, speed and a time scale the user drags or scrolls through. '
      + 'Offer to use timeline(key, name, { end, unit, seconds, still }, fn) (see the 3d-viewainius skill) in place of the play toggle, the hour slider, the onFrame code that counts the time and any label that shows it. Not for motion that only repeats, such as air or water in a pipe.' },
];

const codeOnly = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
export const findUpgrades = source => { const code = codeOnly(source); return UPGRADES.filter(u => u.old(code)); };

// the note about one model; once: only what was not told about this model before (seenFile remembers it)
export function upgradeNote(ws, rel, { once, seenFile } = {}) {
  if (!rel) return ''; let source; const file = path.join(ws, rel, 'model.js'); try { source = fs.readFileSync(file, 'utf8'); } catch { return ''; }
  let list = findUpgrades(source);
  if (once) {
    let seen = {}; try { seen = JSON.parse(fs.readFileSync(seenFile, 'utf8')) || {}; } catch {}
    const told = Array.isArray(seen[rel]) ? seen[rel] : []; list = list.filter(u => !told.includes(u.id)); if (!list.length) return '';
    fs.writeFileSync(seenFile, JSON.stringify({ ...seen, [rel]: [...told, ...list.map(u => u.id)] }, null, 2));
  }
  if (!list.length) return '';
  return `[3D Viewainius] The app can do more than when ${file} was made:\n${list.map((u, i) => ` ${i + 1}. (since ${u.since}) ${u.tell}`).join('\n')}\n`
    + 'Do what the user asked first. Then offer this in one or two plain sentences and wait for their yes: never change the model for it unasked. '
    + 'After a yes: read model.js again, copy it to .trash/ in the workspace under a name with the date, take a screenshot, change it, check status, and compare a new screenshot: apart from the change the model must look the same.\n';
}
