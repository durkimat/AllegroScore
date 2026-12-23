/** The few pages the server writes itself. Plain English, and always one thing to do next. */

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const STYLE = `body{font:17px/1.5 system-ui,sans-serif;background:#f4f4f2;color:#1b1d21;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;padding:32px;border-radius:14px;width:min(440px,90vw);box-shadow:0 8px 30px rgba(0,0,0,.12)}
h1{margin:0 0 12px;font-size:22px}a.button,button{display:inline-block;font:inherit;background:#3b5bdb;color:#fff;border:0;border-radius:8px;padding:10px 18px;text-decoration:none;cursor:pointer}
input{font:inherit;padding:9px 10px;border:1px solid #c9ccd3;border-radius:8px;width:100%;box-sizing:border-box;margin-bottom:8px}
ul{list-style:none;padding:0}li{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid #eee;align-items:center}
li button{background:#eee;color:#1b1d21;padding:4px 10px;font-size:14px}.note{color:#5c6270;font-size:15px}`;

export function page(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · AllegroScore</title><style>${STYLE}</style><main><h1>${escapeHtml(title)}</h1>${body}</main></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
}

const button = (label: string, href: string) => `<p><a class="button" href="${href}">${escapeHtml(label)}</a></p>`;

export const signInPage = () => page('Welcome to AllegroScore', `<p>A score editor with a tutor beside you.</p>${button('Continue with Google', '/auth/google')}<p class="note">We receive your name and email address. We never see your password.</p>`);

export const notInvitedPage = (email: string) =>
  page('You are not on the list yet', `<p>AllegroScore is being tested by invitation. You signed in as <b>${escapeHtml(email)}</b>.</p><p>Send that address to the person who told you about AllegroScore and ask them to invite you, then try again.</p>${button('Try another account', '/auth/google')}`, 403);

export const tryAgainPage = (what: string) => page('Sign-in did not finish', `<p>${escapeHtml(what)}</p>${button('Try again', '/auth/google')}`, 400);

export const notSetUpPage = () => page('This site is not ready yet', '<p>Sign-in has not been set up. If you run this site, run the set-up command again and it will ask for what is missing.</p>', 503);

export const faultPage = () => page('Something went wrong on our side', `<p>Anything you have written is still on your computer.</p>${button('Try again', '/')}`, 500);

export function consentPage(clientName: string, host: string, local: boolean, handle: string, email: string, headers: Headers): Response {
  const res = page('Let your assistant work on your scores?', `<p><b>${escapeHtml(clientName)}</b> (sending to <b>${escapeHtml(host)}</b>) asks to work with AllegroScore as <b>${escapeHtml(email)}</b>.</p>
<p>It will be able to read the score you have open and suggest changes. Nothing changes unless you accept it.</p>${local ? '<p class="note">This sends access to a program on your computer. Only continue if you have just started connecting one.</p>' : ''}
<form method="post"><input type="hidden" name="handle" value="${escapeHtml(handle)}"><button name="decision" value="approve">Allow</button> <button name="decision" value="deny">No</button></form>`);
  headers.forEach((v, k) => res.headers.append(k, v));
  return res;
}

export function invitePage(invited: string[], message = '', reports: { email: string; at: number; checks: string }[] = []): Response {
  const problems = reports.map((r) => `<li><span>${escapeHtml(new Date(r.at).toISOString().slice(0, 16).replace('T', ' '))} · ${escapeHtml(r.email)}<br><span class="note">${escapeHtml(r.checks.split(' ').filter((c) => !c.endsWith(':ok')).join(', ') || 'all working')}</span></span></li>`).join('');
  const rows = invited.map((e) => `<li><span>${escapeHtml(e)}</span><form method="post" action="/admin/remove"><input type="hidden" name="email" value="${escapeHtml(e)}"><button>Remove</button></form></li>`).join('');
  return page('Invite people', `${message ? `<p><b>${escapeHtml(message)}</b></p>` : ''}<form method="post" action="/admin/invite"><input type="email" name="email" required placeholder="Their Google email address" aria-label="Email address to invite"><button>Invite</button></form>
<ul>${rows || '<li class="note">Nobody has been invited yet.</li>'}</ul><p class="note">We do not send them anything: tell them the address of this site.</p>${problems ? `<h2>Problems reported</h2><ul>${problems}</ul>` : ''}<p><a href="/">Back to the editor</a></p>`);
}
