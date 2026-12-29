// The folder name for a project or library item: "Žalia gatvė 11" -> zalia-gatve-11. The server makes folders with it, the viewer shows it while a name is typed.
export const slug = (s, none = 'import') => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-|-$/g, '') || none;
