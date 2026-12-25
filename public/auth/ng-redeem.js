/* NurseGulf - redeem a lifetime access code
 * -----------------------------------------
 * One screen, one field. A code is single-use and binds to the account that
 * redeems it. The grant happens in the database (public.redeem_lifetime_code), so
 * nothing here can hand out access: this file asks and reports the answer.
 *
 * Loaded by index.html after auth/ng-auth.js. Inert until that module is
 * there, so a failed load leaves the site exactly as it is.
 *
 * Public surface
 *   window.NurseGulfRedeem.open([code])  open the dialog, optionally prefilled
 *   window.NurseGulfRedeem.menuItem()    a ready-made menu button, if the
 *                                        accounts module would rather place it
 *
 * It also places its own menu item when it sees the account menu, so no edit
 * to ng-auth.js is needed for the normal path.
 */
(function () {
  'use strict';

  /* The base every asset this module pulls is built from. It used to be the literal
     '/nursegulf/', which is the GitHub Pages subpath: on the canonical origin the site sits at
     the root, so the dialog's stylesheet was requested at /nursegulf/auth/ng-redeem.css and came
     back 404. The module's own script URL is the honest source for where it was loaded from. */
  var B = (function () {
    try {
      var s = document.currentScript && document.currentScript.src;
      if (!s) {
        var l = document.querySelector('link[href*="auth/ng-redeem.css"]');
        s = l ? l.href : '';
      }
      if (s) return s.replace(/auth\/ng-redeem\.(js|css).*$/, '');
    } catch (e) {}
    return location.pathname.replace(/redeem\/.*$/, '');
  })();
  var PENDING = 'ngr.pending';
  var state = {
    ent: null,        /* { plan, granted_at } or null */
    busy: false,
    opened: false,
    autoTried: false,
    storedTried: false
  };
  var ui = {};
  var cssAdded = false;
  var menuWatch = null;

  /* ---------------------------------------------------------------- utils */

  function auth() { return window.NurseGulfAuth || null; }
  function client() { var a = auth(); return a && a.client ? a.client : null; }
  function session() {
    var a = auth();
    return a && typeof a.getSession === 'function' ? a.getSession() : null;
  }

  /* A raw session, verified or not. The redeem call needs a session, not a
     verified one: an account that signed up a minute ago and typed its code is
     allowed to redeem, and that redemption is what marks it verified. */
  function liveSession() {
    var c = client();
    if (!c || !c.auth || typeof c.auth.getSession !== 'function') return null;
    try { return c.auth.getSession(); } catch (e) { return null; }
  }

  function h(tag, attrs, kids) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (kids || []).forEach(function (kid) {
      if (!kid) return;
      node.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    });
    return node;
  }

  /* Sixteen characters, four groups of four, letters and digits. Accepts
     anything the visitor types or pastes: the letters are uppercased, anything
     that is not a letter or a digit is dropped, the three letters that are not
     in the code alphabet are read as the digit they look like (I and L as 1, O
     as 0, and a typed U as V), and the dashes are put back every four. The
     database normalises the same way, so what is shown here and what is stored
     can never disagree. */
  function norm(raw) {
    var v = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    v = v.replace(/[IL]/g, '1').replace(/O/g, '0').replace(/U/g, 'V');
    v = v.slice(0, 16);
    var out = '';
    for (var i = 0; i < v.length; i += 4) {
      if (out) out += '-';
      out += v.slice(i, i + 4);
    }
    return out;
  }
  function complete(v) { return /^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/.test(v); }

  function messageFor(reason) {
    switch (reason) {
      case 'not_found':    return 'That code is not recognised. Check it against the message you were sent.';
      case 'used':         return 'This code is already active on another account. A code locks to the account that uses it and cannot be moved to a second one.';
      case 'revoked':      return 'This code has been withdrawn. Ask for a new one.';
      case 'signed_out':   return 'Sign in first, then paste your activation code.';
      default:             return 'Something went wrong. Try again in a moment.';
    }
  }

  function networkMessage(err) {
    var s = String((err && (err.message || err.error_description)) || '');
    if (/Failed to fetch|NetworkError|Load failed/i.test(s)) {
      return 'No connection to the server. Check your internet and try again.';
    }
    if (/JWT|token|session/i.test(s)) return 'Your session has ended. Sign in again, then paste your code.';
    return 'Something went wrong. Try again in a moment.';
  }

  /* --------------------------------------------------------------- styling */

  function addCss() {
    if (cssAdded || document.getElementById('ng-redeem-css')) return;
    cssAdded = true;
    var link = document.createElement('link');
    link.id = 'ng-redeem-css';
    link.rel = 'stylesheet';
    link.href = B + 'auth/ng-redeem.css';
    document.head.appendChild(link);
  }

  /* ------------------------------------------------------------ entitlement */

  function readEntitlement() {
    var a = auth();
    if (a && typeof a.getEntitlement === 'function') {
      var v = a.getEntitlement();
      if (v && v.plan) { state.ent = v; return Promise.resolve(v); }
    }
    var c = client();
    if (!c) { state.ent = null; return Promise.resolve(null); }
    return Promise.resolve(liveSession()).then(function (res) {
      /* supabase-js v2 resolves { data: { session } }, so the wrapper object is truthy even for a
         signed-out visitor: this guard let the query through with no token, and every anonymous
         page view logged a 401 on the entitlements table. Read the session out of the wrapper. */
      var sess = res && (res.data ? res.data.session : res);
      if (!sess) { state.ent = null; return null; }
      return c.from('entitlements').select('plan, granted_at').maybeSingle().then(function (res) {
        var row = res && res.data;
        state.ent = row && row.plan ? row : null;
        return state.ent;
      }, function () { return null; });
    });
  }

  /* ------------------------------------------------------------------- ui */

  var ICON_KEY =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v3M20 12v2"/></svg>';

  function build() {
    if (ui.overlay) return;

    ui.err = h('p', { class: 'ng-err', role: 'alert', hidden: true });
    ui.input = h('input', {
      class: 'ng-input ngr-code',
      id: 'ngr-code',
      type: 'text',
      inputmode: 'text',
      autocomplete: 'off',
      autocapitalize: 'characters',
      autocorrect: 'off',
      spellcheck: 'false',
      maxlength: '19',
      placeholder: 'XXXX-XXXX-XXXX-XXXX',
      'aria-describedby': 'ngr-help',
      oninput: onInput,
      onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); submitDialog(); } }
    });

    ui.submit = h('button', {
      class: 'ng-submit', type: 'button', onclick: submitDialog
    }, ['Save the code']);

    ui.hint = h('p', { class: 'ng-hint', id: 'ngr-help', text: 'Each code works once, on one account. NurseGulf is free with an account, so a code adds nothing you do not already have.' });

    ui.form = h('div', { class: 'ngr-form' }, [
      h('div', { class: 'ng-form-field' }, [
        h('label', { for: 'ngr-code', text: 'Activation code' }),
        ui.input,
        ui.err,
        ui.hint
      ]),
      ui.submit
    ]);

    ui.done = h('div', { class: 'ng-done', hidden: true });
    ui.body = h('div', { class: 'ngr-body' }, [ui.form, ui.done]);

    ui.title = h('h2', { id: 'ngr-title', text: 'Add your activation code' });
    ui.sub = h('p', { text: 'Paste the activation code we send you by hand. Everything on NurseGulf is free with an account, so a code adds nothing extra; it is recorded on your account.' });

    ui.card = h('div', {
      class: 'ng-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ngr-title',
      tabindex: '-1'
    }, [
      h('div', { class: 'ng-head' }, [
        h('div', { class: 'ng-mark', html: ICON_KEY }),
        h('div', {}, [ui.title, ui.sub]),
        h('button', {
          class: 'ng-x', type: 'button', 'aria-label': 'Close', onclick: close,
          html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" ' +
                'stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
        })
      ]),
      ui.body
    ]);

    ui.overlay = h('div', {
      class: 'ng-overlay ng-root', hidden: true,
      onclick: function (e) { if (e.target === ui.overlay) close(); }
    }, [ui.card]);

    document.body.appendChild(ui.overlay);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && ui.overlay && !ui.overlay.hidden) close();
    });
  }

  function onInput() {
    if (!ui.err.hidden) showError('');
    var typed = ui.input.value;
    var empty = typed.replace(/[^A-Za-z0-9]/g, '') === '';
    var next = empty ? '' : norm(typed);
    if (next !== typed) {
      ui.input.value = next;
      try { ui.input.setSelectionRange(next.length, next.length); } catch (e) {}
    }
    ui.submit.disabled = state.busy || !complete(norm(ui.input.value));
  }

  function showError(msg) {
    ui.err.textContent = msg || '';
    ui.err.hidden = !msg;
    if (ui.hint) ui.hint.hidden = !!msg;
    ui.input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) { try { ui.input.focus({ preventScroll: true }); } catch (e) { ui.input.focus(); } }
  }

  function busy(on) {
    state.busy = !!on;
    ui.submit.disabled = !!on;
    ui.submit.innerHTML = '';
    if (on) {
      ui.submit.appendChild(h('span', { class: 'ng-spinner' }));
      ui.submit.appendChild(document.createTextNode('Checking your code'));
    } else {
      ui.submit.appendChild(document.createTextNode('Save the code'));
      ui.submit.disabled = !complete(norm(ui.input.value));
    }
  }

  function showForm(prefill) {
    if (prefill !== undefined) ui.input.value = prefill ? norm(prefill) : '';
    ui.form.hidden = false;
    ui.done.hidden = true;
    ui.title.textContent = 'Add your activation code';
    ui.sub.textContent = 'Paste the activation code we send you by hand. Everything on NurseGulf is free with an account, so a code adds nothing extra; it is recorded on your account.';
    showError('');
    busy(false);
    try { ui.input.focus({ preventScroll: true }); } catch (e) { ui.input.focus(); }
  }

  function showSuccess(already) {
    ui.form.hidden = true;
    ui.done.hidden = false;
    ui.title.textContent = already ? 'This code is already used' : 'Code recorded';
    ui.sub.textContent = '';
    ui.done.innerHTML = '';
    ui.done.appendChild(h('div', { class: 'ng-badge' }, [
      h('div', { html: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" ' +
        'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' })
    ]));
    ui.done.appendChild(h('p', {
      text: already
        ? 'The code was not used a second time. It stays on the account that spent it, and nothing has changed.'
        : 'The code is recorded on your account. Everything on NurseGulf is free with an account, so nothing extra was unlocked and nothing was charged.'
    }));
    /* Every message the platform sends ends with the sign-off, including this one. */
    ui.done.appendChild(h('p', { class: 'ngr-sign', text: 'Team NurseGulf' }));
    ui.done.appendChild(h('button', { class: 'ng-submit', type: 'button', onclick: close }, ['Done']));
    /* focus the card, not the button: the dialog is announced and Tab reaches
       Done, without a focus ring sitting on a button nobody has tabbed to */
    setTimeout(function () {
      try { ui.card.focus({ preventScroll: true }); } catch (e) { ui.card.focus(); }
    }, 40);
  }

  function open(code) {
    addCss();
    build();
    ui.overlay.hidden = false;
    requestAnimationFrame(function () { ui.overlay.setAttribute('data-open', 'true'); });
    document.documentElement.style.overflow = 'hidden';
    state.opened = true;
    readEntitlement().then(function (ent) {
      if (ent && ent.plan === 'lifetime') { showSuccess(true); return; }
      showForm(code || '');
    });
  }

  function close() {
    if (!ui.overlay) return;
    ui.overlay.removeAttribute('data-open');
    document.documentElement.style.overflow = '';
    setTimeout(function () {
      if (!ui.overlay.getAttribute('data-open')) ui.overlay.hidden = true;
    }, 180);
  }

  /* ------------------------------------------------------- the dialog submit */

  function submitDialog() {
    if (state.busy) return;
    var v = norm(ui.input.value);
    if (!complete(v)) {
      showError('That is not a full activation code yet. A code is sixteen characters, in four groups of four.');
      return;
    }
    var c = client();
    if (!c) { showError('The account tools are still loading. Try again in a second.'); return; }
    /* a session, verified or not: the redemption is what marks an account
       verified, so an account that signed up a minute ago must be able to
       spend its code right here */
    return Promise.resolve(liveSession()).then(function (live) {
      if (!(live && live.data && live.data.session)) {
        showError('Sign in first, then paste your activation code.');
        return;
      }
      busy(true);
      showError('');
      return c.rpc('redeem_lifetime_code', { p_code: v }).then(function (res) {
        if (res && res.error) { busy(false); showError(networkMessage(res.error)); return; }
        var out = res && res.data;
        if (out && out.ok) {
          readEntitlement().then(refreshMenuItem);
          showSuccess(out.reason === 'already');
          return;
        }
        busy(false);
        showError(messageFor(out && out.reason));
      }, function (err) {
        busy(false);
        showError(networkMessage(err));
      });
    });
  }

  /* ---------------------------------------------------------- menu item */

  function menuLabel() {
    if (state.ent && state.ent.plan === 'lifetime') return 'Activation code \u00b7 recorded';
    return 'Add an activation code';
  }

  function makeMenuItem() {
    var b = h('button', {
      type: 'button', 'data-ngr-item': '1', onclick: function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (ui.menu) { ui.menu.hidden = true; }
        open('');
      }
    }, [menuLabel()]);
    return b;
  }

  function refreshMenuItem() {
    var b = document.querySelector('[data-ngr-item]');
    if (b) b.textContent = menuLabel();
  }

  /* The accounts module builds and rebuilds its menu, so the item is placed
     by watching for it rather than by editing that file. */
  function watchMenu() {
    if (menuWatch || typeof MutationObserver !== 'function') return;
    menuWatch = new MutationObserver(function () {
      var menus = document.querySelectorAll('.ng-menu');
      for (var i = 0; i < menus.length; i++) {
        var m = menus[i];
        if (!m.querySelector('[data-ngr-item]') && m.querySelector('.ng-menu-meta')) {
          m.appendChild(makeMenuItem());
        }
      }
    });
    menuWatch.observe(document.body, { childList: true, subtree: true });
  }

  /* A code in the link opens the dialog once the visitor is signed in, so the
     whole thing is: open link, create account, the code is already there. */
  function takePendingFromUrl() {
    var code = '';
    try {
      var q = new URLSearchParams(window.location.search);
      code = q.get('code') || '';
      if (!code && window.location.hash) {
        var m = /code=([^&]+)/.exec(window.location.hash);
        if (m) code = decodeURIComponent(m[1]);
      }
    } catch (e) { code = ''; }
    if (code) {
      try { sessionStorage.setItem(PENDING, norm(code)); } catch (e) {}
    }
  }

  function pendingCode() {
    try {
      var v = sessionStorage.getItem(PENDING);
      return v && complete(norm(v)) ? norm(v) : '';
    } catch (e) { return ''; }
  }

  function pendingSilent() {
    try { return sessionStorage.getItem(PENDING + '.silent') === '1'; } catch (e) { return false; }
  }

  function clearPending() {
    try {
      sessionStorage.removeItem(PENDING);
      sessionStorage.removeItem(PENDING + '.silent');
    } catch (e) {}
  }

  /* ------------------------------------------------- for the Key ID field */

  /* Results that arrive when no dialog is open are shown in the account
     module's own toast, so the form can stay a form. */
  function toast(msg) {
    if (!msg) return;
    var el = h('div', { class: 'ng-toast ng-root', role: 'status', text: msg });
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.setAttribute('data-show', 'true'); });
    setTimeout(function () {
      el.removeAttribute('data-show');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
    }, 5200);
  }

  /* Keep a Key ID for later, without trying it now. `silent` means: apply it
     on its own once the visitor is signed in, do not open a dialog over
     whatever they are doing. */
  function remember(raw, silent) {
    var v = norm(raw);
    if (!complete(v)) return false;
    try {
      sessionStorage.setItem(PENDING, v);
      sessionStorage.setItem(PENDING + '.silent', silent ? '1' : '0');
    } catch (e) { return false; }
    return true;
  }

  /* One call for the optional Key ID field on the sign-in / create-account
     form. It never throws and never rejects: it always resolves to
       { ok: boolean, reason: string, message: string }
     where message is the sentence to show under the field, and an empty
     string means show nothing. A wrong or missing Key ID is reported, never
     raised, so the account that was just created stands.

     Order for the caller: create the account or sign in first, then call this
     with the field's text. If no session exists yet (email confirmation
     required), it keeps the Key ID and applies it once the visitor is in. */
  function redeemInline(raw, opts) {
    var silent = !!(opts && opts.silent);
    var v = norm(raw);

    function done(ok, reason, message) {
      if (ok) {
        if (silent) toast(message);
        /* read the row back before reporting success, so isLifetime() and the
           granted date are true the moment the caller sees the result */
        return readEntitlement().then(function () {
          refreshMenuItem();
          return { ok: ok, reason: reason, message: message };
        });
      }
      return Promise.resolve({ ok: ok, reason: reason, message: message });
    }

    if (!v) return Promise.resolve(done(false, 'empty', ''));
    if (!complete(v)) {
      return Promise.resolve(done(false, 'malformed',
        'That is not a full activation code. A code is sixteen characters, in four groups of four.'));
    }

    var c = client();
    if (!c) {
      remember(v, true);
      return Promise.resolve(done(false, 'unavailable',
        'We could not check the activation code just now. It is saved and will be tried again.'));
    }
    /* A session is what the redeem call needs, not a verified one. Asking
       NurseGulfAuth would report an unverified account as signed out, and the
       code would be kept for later instead of spent, so ask the auth client
       directly and let the redemption be the thing that grants the plan. */
    return Promise.resolve(liveSession()).then(function (live) {
      if (!(live && live.data && live.data.session)) {
        remember(v, true);
        return done(false, 'pending',
          'Saved. Your activation code will be applied as soon as you are signed in.');
      }
      return c.rpc('redeem_lifetime_code', { p_code: v }).then(function (res) {
        if (res && res.error) {
          remember(v, true);
          return done(false, 'network',
            'We could not check the activation code just now. It is saved and will be tried again.');
        }
        var out = res && res.data;
        if (out && out.ok) {
          clearPending();
          return done(true, out.reason, 'Code accepted and recorded on your account. Everything on NurseGulf is free with an account, so nothing extra was unlocked.');
        }
        return done(false, (out && out.reason) || 'error', messageFor(out && out.reason));
      }, function () {
        remember(v, true);
        return done(false, 'network',
          'We could not check the activation code just now. It is saved and will be tried again.');
      });
    });
  }

  /* ------------------------------------- the interface ng-auth.js calls */

  /* Their contract: truthy, or an object carrying plan or granted_at, means the
     account has lifetime access now. {ok:false} means it does not.
       success: { ok:true, plan:'lifetime', granted_at, reason, message }
       failure: { ok:false, reason, message }
     An empty Key ID resolves to {ok:false, reason:'empty', message:''}: do not
     call this for an empty field, and show nothing when message is empty. */
  function redeem(keyId) {
    return redeemInline(keyId).then(function (r) {
      if (r.ok) {
        return {
          ok: true,
          plan: 'lifetime',
          granted_at: (state.ent && state.ent.granted_at) || null,
          reason: r.reason,
          message: r.message
        };
      }
      return { ok: false, reason: r.reason, message: r.message };
    });
  }

  /* Called once by ng-auth.js after sign-in. Idempotent. Places the menu item
     and reads the flag; never opens a dialog. */
  function mount() {
    addCss();
    watchMenu();
    return readEntitlement().then(function (ent) { refreshMenuItem(); return ent; });
  }

  function maybeAutoOpen() {
    if (state.autoTried || state.opened) return;
    var code = pendingCode();
    if (!code) return;
    var silent = pendingSilent();
    if (session()) { startAutoOpen(code, silent); return; }
    /* an account that has not verified yet can still spend its code, so do not
       give up just because NurseGulfAuth reports it as signed out */
    Promise.resolve(liveSession()).then(function (res) {
      if (res && res.data && res.data.session) startAutoOpen(code, silent);
    });
  }

  function startAutoOpen(code, silent) {
    /* let the accounts dialog finish closing before this one opens */
    var waited = 0;
    var tick = setInterval(function () {
      waited += 500;
      var other = document.querySelector('.ng-overlay[data-open="true"]');
      if (other && waited < 20000) return;
      clearInterval(tick);
      state.autoTried = true;
      if (silent) {
        redeemInline(code, { silent: true }).then(function (r) {
          if (r.reason !== 'network') clearPending();
        });
        return;
      }
      clearPending();
      open(code);
    }, 500);
  }

  /* ---------------------------------------------------------------- boot */

  /* Their fallback: if this module had not loaded when the visitor typed a Key
     ID, ng-auth.js leaves it in localStorage under ng.keyid. Redeem it as soon
     as there is a session, and clear it once the answer is final. */
  var STORED_KEY = 'ng.keyid';

  function storedKeyId() {
    var v = '';
    try { v = localStorage.getItem(STORED_KEY) || ''; } catch (e) { return ''; }
    return complete(norm(v)) ? norm(v) : '';
  }

  function dropStoredKeyId() {
    try { localStorage.removeItem(STORED_KEY); } catch (e) {}
  }

  function maybeTakeStored() {
    if (state.storedTried) return;
    if (session()) { takeStored(); return; }
    Promise.resolve(liveSession()).then(function (res) {
      if (res && res.data && res.data.session) takeStored();
    });
  }

  function takeStored() {
    if (state.storedTried) return;
    var v = storedKeyId();
    if (!v) return;
    state.storedTried = true;
    redeem(v).then(function (r) {
      if (r.reason !== 'network' && r.reason !== 'pending') dropStoredKeyId();
    });
  }

  function boot() {
    if (!auth()) return false;
    addCss();
    watchMenu();
    takePendingFromUrl();
    setInterval(maybeAutoOpen, 1500);
    setInterval(maybeTakeStored, 1500);
    maybeTakeStored();
    readEntitlement().then(refreshMenuItem);
    return true;
  }

  if (!boot()) {
    var tries = 0;
    var wait = setInterval(function () {
      tries += 1;
      if (boot() || tries > 40) clearInterval(wait);
    }, 500);
  }

  window.NurseGulfRedeem = {
    open: function (code) { open(code || ''); },
    menuItem: makeMenuItem,
    refresh: function () { return readEntitlement().then(refreshMenuItem); },
    isLifetime: function () { return !!(state.ent && state.ent.plan === 'lifetime'); },
    /* the two calls ng-auth.js makes */
    redeem: redeem,
    mount: mount,
    /* the same thing, plus the pending-save behaviour, for a caller that wants
       the reason as well as the sentence */
    redeemInline: redeemInline,
    remember: remember,
    messageFor: messageFor
  };
})();
