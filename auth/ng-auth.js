/* NurseGulf accounts
 * ------------------
 * Signup, sign-in, password recovery and the
 * interaction gate, in one self-contained module so the site can ship it
 * without a rebuild of the app bundle.
 *
 * Loaded by index.html after vendor/supabase.js and config.js.
 * Exposes window.NurseGulfAuth for anything that wants the session directly.
 */
(function () {
  'use strict';

  var CFG = window.NURSEGULF_AUTH || {};
  var configured =
    typeof CFG.supabaseUrl === 'string' &&
    typeof CFG.supabaseAnonKey === 'string' &&
    CFG.supabaseUrl.indexOf('YOUR-') === -1 &&
    CFG.supabaseAnonKey.indexOf('YOUR-') === -1;

  if (!configured || !window.supabase || typeof window.supabase.createClient !== 'function') {
    /* Not wired up yet: leave the site exactly as it is rather than break it. */
    if (window.console) console.info('[NurseGulf] accounts are not configured yet; the site is running open.');
    return;
  }

  var BRAND = CFG.brandName || 'NurseGulf';
  var SUPPORT = CFG.supportEmail || '';
  var STORE_KEY = 'nursegulf-auth';
  var RECOVERY = CFG.passwordRecoveryEnabled === true;
  /* Email confirmation. While this is false an account is usable the moment it is created and
     no page asks for a code, which is what every signup today depends on. It goes true only
     when the mailbox lane says the sender is live: a code that cannot arrive is a signup that
     cannot finish. */
  /* Whether the signup and sign-in screens should expect a code. The flow itself follows what the
     project answers - a signup that comes back with a session is in, one that comes back without
     is on the code screen - so this flag can be wrong without stranding anybody. It only decides
     whether a reload reopens a code screen that was already open. */
  var CONFIRM = CFG.emailConfirmationEnabled === true;

  var client = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: {
      persistSession: true,        /* keeps the device signed in between visits */
      autoRefreshToken: true,      /* refreshes the session silently in the background */
      detectSessionInUrl: false,   /* nothing is signed in from a link on arrival */
      flowType: 'pkce',
      storageKey: STORE_KEY
    }
  });

  var state = {
    session: null,
    profile: null,
    verified: false,
    entitlement: null,
    access: null,
    keyId: '',
    view: 'signup',       /* signup | signin | recover | newpass | done */
    purpose: 'signup',    /* signup | recovery */
    email: '',
    name: '',
    busy: false,
    pending: null,        /* the element whose click opened the dialog */
    replay: false,
    resendAt: 0,
    resetSent: false,    /* the reset link has been asked for, so the screen says so */
    tries: 0,            /* wrong codes entered against the code on screen */
    dirty: false,        /* something was typed or tried since the last code went out */
    sentLabel: '',       /* The one line under the button: "Code sent" the first time, and the
                            plain truth after that, that the older code no longer works. */
    codeUI: null         /* the code screen's own nodes, so a send can repaint it in place */
  };

  /* The code screen's timer, and the numbers that bound it. */
  var auto = { timer: null };

  /* What this module knows, and what the page is allowed to say.

     phase is 'unknown' until the stored session has actually been probed. A page that paints
     "signed out" while that probe is in flight shows a signed-in person the wrong state, and it
     did: for the first seconds of every load they got the sign-up note and a dead answer button
     next to their own avatar. There are three states, not two, and only one of them means signed
     out.

     progressReady says the account's saved answers have been read into this browser. Until it is
     true, a number on the analytics screen would be this device's copy presented as the account's. */
  var phase = 'unknown';
  var progressReady = false;
  var progressState = 'idle';   /* idle | loading | ready | failed */
  /* A save that has not landed. The answers are on this device and not on the account, which is
     the same thing a failed read means, so the page says it the same way instead of the console
     being the only witness. Cleared when a save lands, or when the connection returns and the
     held save goes up. */
  var saveFailed = false;
  var pendingSave = false;
  var saveRetryTimer = null;
  /* Which half of the progress path owns the 'failed' state on screen. A save that lands must not
     clear a failed READ: the account's copy still has not been read, and 'ready' would claim it
     had. */
  var failedSource = '';

  function announce() {
    try { window.dispatchEvent(new Event('ng:auth')); } catch (e) { /* no window yet */ }
  }

  function setPhase(next) {
    if (phase !== next) phase = next;
    announce();
  }

  function setProgressState(next) {
    if (next === 'ready') failedSource = '';
    progressState = next;
    progressReady = next === 'ready';
    announce();
  }

  /* A click that lands before the session probe answers is held, not decided: signed in, it is
     replayed at the control the person aimed at; signed out, it opens the account dialog. */
  function whenSettled(fn) {
    if (phase !== 'unknown') { fn(true); return; }
    var done = false;
    var timer = null;
    var onAuth = function () { finish(true); };
    var finish = function (settled) {
      if (done) return;
      done = true;
      window.removeEventListener('ng:auth', onAuth);
      if (timer) clearTimeout(timer);
      fn(settled);
    };
    window.addEventListener('ng:auth', onAuth);
    timer = setTimeout(function () { finish(false); }, 5000);
  }

  var ui = {};

  /* ---------------------------------------------------------------- utils */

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

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function firstName(name) {
    return String(name || '').trim().split(/\s+/)[0] || '';
  }

  /* Country codes the signup offers, Egypt first because most people who use this are in Egypt
     or the Gulf. A number typed in full international form (+...) is used exactly as typed and
     the picker is ignored, so the list never blocks anyone whose country is not on it. */
  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
  }

  function passwordScore(v) {
    var s = 0;
    if (!v) return 0;
    if (v.length >= 8) s++;
    if (v.length >= 12) s++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
    if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++;
    return Math.min(s, 4);
  }

  /* Supabase answers a second email to the same address with "For security purposes, you can only
     request this after 47 seconds." The number is the one honest thing to say, and it is the
     project's own limit, so repeat it rather than saying "a few seconds" when it may be a minute. */
  function waitMessage(err) {
    var raw = String((err && (err.message || err.error_description || err.msg)) || '').toLowerCase();
    if (raw.indexOf('for security purposes') === -1) return '';
    var m = /after (\d+) seconds?/.exec(raw);
    return m ? 'One email a minute. Try again in ' + m[1] + ' seconds.' : 'One email a minute. Try again in about a minute.';
  }

  function mapError(err) {
    var raw = String((err && (err.message || err.error_description || err.msg)) || '').toLowerCase();
    if (!raw) return 'Something went wrong. Please try again.';
    if (raw.indexOf('invalid login credentials') !== -1) return 'That email and password do not match an account.';
    if (raw.indexOf('email not confirmed') !== -1) return 'This account cannot sign in yet. Write to ' + SUPPORT + ' and we will sort it out.';
    if (raw.indexOf('already registered') !== -1 || raw.indexOf('already been registered') !== -1) return 'That email already has an account. If it is yours, write to ' + SUPPORT + ' and it will be restored.';
    if (raw.indexOf('otp_expired') !== -1 || raw.indexOf('invalid or has expired') !== -1) return 'That code is not right, or it has expired. Ask for a new one.';
    if (raw.indexOf('token has expired') !== -1 || (raw.indexOf('invalid') !== -1 && raw.indexOf('token') !== -1)) return 'That sign-in did not work. Try again with your email and password.';
    if (raw.indexOf('for security purposes') !== -1) return waitMessage(err) || 'One email a minute. Try again in about a minute.';
    if (raw.indexOf('rate limit') !== -1) return 'Too many attempts in a short time. Please wait a few minutes.';
    if (raw.indexOf('password') !== -1 && (raw.indexOf('least') !== -1 || raw.indexOf('short') !== -1 || raw.indexOf('weak') !== -1)) return 'Please use a password with at least 8 characters.';
    if (raw.indexOf('unable to validate email') !== -1) return 'That email address does not look right.';
    if (raw.indexOf('failed to fetch') !== -1 || raw.indexOf('networkerror') !== -1 || raw.indexOf('load failed') !== -1) return 'Cannot reach the server. Check your connection and try again.';
    if (raw.indexOf('signups not allowed') !== -1) return 'New signups are paused right now. Please try again later.';
    return 'Something went wrong. Please try again.';
  }

  /* -------------------------------------------------------------- profile */

  function displayName() {
    if (state.profile && state.profile.full_name) return state.profile.full_name;
    var meta = state.session && state.session.user && state.session.user.user_metadata;
    if (meta && meta.full_name) return meta.full_name;
    return state.email || (state.session && state.session.user && state.session.user.email) || '';
  }

  /* One profile read at a time. Two startup paths both ask on every load - the
     initial auth event near the bottom of this file, and the explicit getSession
     that follows it - and each used to send its own query for the same row. A
     caller that arrives while a read is in flight now joins it. The read is
     keyed to the account it was started for, and the profile is only written
     when that account is still the signed-in one, so a sign-in or a sign-out
     during a read never hands one account another account's profile. */
  var profileRead = null;

  function loadProfile() {
    if (!state.session) { state.profile = null; return Promise.resolve(null); }
    var user = state.session.user;
    if (profileRead && profileRead.id === user.id) return profileRead.promise;
    var entry = { id: user.id, promise: null };
    /* Published before the read starts: a read that throws before its first
       await clears the entry inside its own finally, and that clear has to
       find it here rather than after. */
    profileRead = entry;
    entry.promise = readProfile(user, entry);
    return entry.promise;
  }

  function sameUser(uid) {
    return !!(state.session && state.session.user && state.session.user.id === uid);
  }

  async function readProfile(user, entry) {
    try {
      var res = await client
        .from('profiles')
        .select('full_name, phone, email, created_at, verified_at')
        .eq('id', user.id)
        .maybeSingle();
      if (res.error) { if (window.console) console.warn('[NurseGulf] profile read failed', res.error.message); return null; }
      if (!res.data) {
        /* The trigger did not run (rare, e.g. an account created before the
           schema was installed). Repair from the auth record so the app never
           ends up signed in without a profile row. */
        var meta = user.user_metadata || {};
        var repair = await client.from('profiles').upsert({
          id: user.id,
          full_name: meta.full_name || '',
          phone: meta.phone || '',
          email: user.email || ''
        }, { onConflict: 'id' }).select('full_name, phone, email, created_at').maybeSingle();
        if (!repair.error && sameUser(user.id)) state.profile = repair.data;
        syncVerified();
        return state.profile;
      }
      if (sameUser(user.id)) state.profile = res.data;
      syncVerified();
      return state.profile;
    } finally {
      /* Cleared whatever happened, so the next load reads the row again. */
      if (profileRead === entry) profileRead = null;
    }
  }

  /* A code no longer verifies an account. The owner removed the code step on
     8 Dec, so an account is usable the moment it is signed in; state.verified
     keeps its name because a dozen call sites read it, but it now means
     exactly "this session may use the site". */
  /* A session is a usable session: there is no code to wait for. The phase is set here, the moment
     the session is known, and not after the profile read - the profile is a name for the chip, and
     waiting for it was most of the window in which a signed-in reader was told they were not. */
  function syncVerified() {
    state.verified = !!state.session;
    setPhase(state.verified ? 'in' : 'out');
    return state.verified;
  }

  /* What the account is entitled to, read from the row the redeem side writes.
     Every account gets progress storage either way; this is only the plan. */
  async function loadEntitlement() {
    if (!state.session || !state.verified) { state.entitlement = null; return null; }
    var res = await client.from('entitlements').select('plan, granted_at')
      .eq('user_id', state.session.user.id).maybeSingle();
    if (res.error) {
      if (window.console) console.warn('[NurseGulf] entitlement read failed', res.error.message);
      state.entitlement = null;
      return null;
    }
    state.entitlement = res.data ? { plan: res.data.plan, granted_at: res.data.granted_at } : null;
    return state.entitlement;
  }

  /* ---------------------------------------------------------------- access state
     One read decides what a signed-in person is offered: ng_my_access returns visitor, or entitled
     with the plan and the days left. Three states, and the subscribe entry point exists in exactly
     one of them:
       - signed out:        nothing to buy, anywhere. They create an account first.
       - signed in, none:   the subscribe entry point appears. This is the only state that shows it.
       - signed in, has it: nothing. Not a disabled button, not an upgrade prompt, not a link.
     A trial counts as entitled for this purpose, so nobody on a trial is sold the thing twice. */
  function access() {
    if (!state.session || !state.verified) return { state: 'out', plan: null, expires_at: null, days_left: null };
    if (!state.access) return { state: 'unknown', plan: null, expires_at: null, days_left: null };
    return state.access;
  }

  async function loadAccess() {
    if (!state.session || !state.verified) { state.access = null; return null; }
    try {
      var res = await client.rpc('ng_my_access');
      if (res.error) throw new Error(res.error.message);
      var row = res.data;
      if (typeof row === 'string') row = JSON.parse(row);
      state.access = row || { state: 'visitor', plan: null, expires_at: null, days_left: null };
    } catch (e) {
      /* An unreadable access state is not a reason to sell somebody something they may already
         own. Fail closed on the offer, and say nothing on the page. */
      if (window.console) console.warn('[NurseGulf] access read failed', e && e.message);
      state.access = { state: 'unknown', plan: null, expires_at: null, days_left: null };
    }
    if (window.console) console.info('[NurseGulf] access', state.access.state);
    try { window.dispatchEvent(new CustomEvent('nursegulf:access', { detail: state.access })); } catch (e) {}
    return state.access;
  }

  function hasAccess() { return !!(state.session && state.verified); }

  function forgetAccess() { state.access = null; }

  /* Both flows end here: a new account and a returning one go straight in.
     There is no code step and no waiting state to send anyone to. */
  async function afterAuth() {
    stopAuto();
    state.codeUI = null;
    state.sentLabel = '';
    forgetPending();
    await loadProfile();
    await loadAccess();
    /* Both have just been read here, and afterSignIn used to read both again -
       two more round trips for two answers already in hand on every sign-in. */
    await afterSignIn({ profileLoaded: true, accessLoaded: true });
  }

  function touchLastSeen() {
    if (!state.session) return;
    client.from('profiles')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', state.session.user.id)
      .then(function () {}, function () {});
  }

  /* ------------------------------------------------------------------- ui */

  var ICON_HEART =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M19.5 12.6 12 20l-7.5-7.4a4.6 4.6 0 0 1 6.5-6.5l1 1 1-1a4.6 4.6 0 0 1 6.5 6.5Z"/></svg>';
  var ICON_CHECK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>';
  var ICON_X =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  function buildUI() {
    ui.body = h('div', { class: 'ng-body' });
    ui.title = h('h2', { id: 'ng-title', text: 'Create your account' });
    ui.sub = h('p', { id: 'ng-sub' });
    ui.close = h('button', { class: 'ng-x', type: 'button', 'aria-label': 'Close', html: ICON_X, onclick: function () { closeDialog(); } });
    ui.tabs = h('div', { class: 'ng-tabs', role: 'tablist', 'aria-label': 'Account' });
    ui.card = h('div', {
      class: 'ng-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ng-title', 'aria-describedby': 'ng-sub'
    }, [
      h('div', { class: 'ng-head' }, [
        h('span', { class: 'ng-mark', html: ICON_HEART }),
        h('div', {}, [ui.title, ui.sub]),
        ui.close
      ]),
      ui.tabs,
      ui.body
    ]);
    ui.overlay = h('div', { class: 'ng-overlay ng-root', hidden: true }, [ui.card]);
    ui.overlay.addEventListener('mousedown', function (e) { if (e.target === ui.overlay) closeDialog(); });
    document.body.appendChild(ui.overlay);

    document.addEventListener('keydown', function (e) {
      if (ui.overlay.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); if (!state.busy) closeDialog(); return; }
      if (e.key === 'Tab') trapFocus(e);
    }, true);
  }

  function trapFocus(e) {
    var focusable = ui.card.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    var list = Array.prototype.filter.call(focusable, function (el) { return !el.disabled && el.offsetParent !== null; });
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function field(opts) {
    var input = h('input', {
      class: 'ng-input',
      id: opts.id,
      name: opts.name,
      type: opts.type || 'text',
      autocomplete: opts.autocomplete || 'off',
      inputmode: opts.inputmode || null,
      placeholder: opts.placeholder || '',
      maxlength: opts.maxlength || null,
      spellcheck: 'false',
      value: opts.value || '',
      'aria-describedby': opts.hintId || null
    });
    var wrap = h('div', { class: 'ng-input-wrap' }, [input]);
    var err = h('p', { class: 'ng-err', id: opts.id + '-err', hidden: true });
    var hint = opts.hint ? h('p', { class: 'ng-hint', id: opts.id + '-hint', text: opts.hint }) : null;
    if (opts.type === 'password') {
      var reveal = h('button', {
        class: 'ng-reveal', type: 'button', 'aria-label': 'Show password', text: 'Show',
        onclick: function () {
          var showing = input.type === 'text';
          input.type = showing ? 'password' : 'text';
          reveal.textContent = showing ? 'Show' : 'Hide';
          reveal.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
          input.focus();
        }
      });
      wrap.appendChild(reveal);
    }
    var node = h('div', { class: 'ng-form-field' + (opts.type === 'password' ? ' ng-form-field--pw' : '') }, [
      h('label', { for: opts.id, text: opts.label }), wrap, hint, err
    ]);
    return { node: node, input: input, err: err, hint: hint };
  }

  function setErr(f, msg) {
    if (!f) return;
    f.err.textContent = msg || '';
    f.err.hidden = !msg;
    f.input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  function clearErrs(fields) {
    Object.keys(fields).forEach(function (k) { setErr(fields[k], ''); });
  }

  function formError() {
    return h('p', { class: 'ng-err', role: 'alert', hidden: true });
  }

  function submitBtn(label) {
    var spinner = h('span', { class: 'ng-spinner', hidden: true });
    var text = h('span', { text: label });
    var btn = h('button', { class: 'ng-submit', type: 'submit' }, [spinner, text]);
    btn.setBusy = function (busy) {
      btn.disabled = busy;
      spinner.hidden = !busy;
      btn.setAttribute('aria-busy', busy ? 'true' : 'false');
    };
    return btn;
  }

  function altLine(text, linkText, onclick) {
    return h('p', { class: 'ng-alt' }, [
      document.createTextNode(text + ' '),
      h('button', { class: 'ng-link', type: 'button', text: linkText, onclick: onclick })
    ]);
  }

  function renderTabs() {
    ui.tabs.innerHTML = '';
    if (state.view !== 'signup' && state.view !== 'signin') { ui.tabs.hidden = true; return; }
    ui.tabs.hidden = false;
    [['signup', 'Create account'], ['signin', 'Sign in']].forEach(function (pair) {
      var active = state.view === pair[0];
      ui.tabs.appendChild(h('button', {
        class: 'ng-tab', type: 'button', role: 'tab', 'aria-selected': active ? 'true' : 'false',
        text: pair[1],
        onclick: function () { if (!state.busy) setView(pair[0]); }
      }));
    });
  }

  function setView(view, opts) {
    state.view = view;
    if (opts && opts.purpose) state.purpose = opts.purpose;
    if (opts && opts.email) state.email = opts.email;
    if (view !== 'code') { stopAuto(); state.codeUI = null; }
    render();
    if (state.view === 'code') startAuto();
    var first = ui.card.querySelector('input:not([type=hidden]), .ng-submit');
    if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }, 30);
  }

  function render() {
    ui.body.innerHTML = '';
    /* Browsing stays open, so the dialog can always be dismissed. Whatever the
       person was trying to do is what reopens it. */
    if (ui.close) ui.close.hidden = false;
    renderTabs();

    if (state.view === 'signup') {
      ui.title.textContent = 'Create your account';
      /* Opened because the free items ran out: say what an account buys, at the
         moment the person has just felt the product work. */
      ui.sub.textContent = 'Takes a minute. Your answers and progress stay with your account, on any device.';
      ui.body.appendChild(signupForm());
    } else if (state.view === 'signin') {
      ui.title.textContent = 'Welcome back';
      ui.sub.textContent = 'Sign in with your email and password.';
      ui.body.appendChild(signinForm());
    } else if (state.view === 'recover') {
      if (RECOVERY && !state.resetSent) {
        ui.title.textContent = 'Reset your password';
        ui.sub.textContent = 'We will email you a six-digit code to set a new one.';
      } else if (RECOVERY) {
        ui.title.textContent = 'Check your email';
        ui.sub.textContent = 'We sent a six-digit code to ' + state.email + '. Enter it here and then choose a new password.';
      } else {
        ui.title.textContent = 'Reset your password';
        ui.sub.textContent = 'Write to ' + SUPPORT + ' from the address on the account and we will set a new password by hand. It can take a few hours.';
      }
      ui.body.appendChild(recoverForm());
    } else if (state.view === 'code') {
      ui.title.textContent = 'Check your email';
      ui.sub.textContent = 'We sent a six-digit code to ' + state.email + '.';
      ui.body.appendChild(codeForm());
    } else if (state.view === 'newpass') {
      ui.title.textContent = 'Choose a new password';
      ui.sub.textContent = 'Set the password you want to use from now on.';
      ui.body.appendChild(newPasswordForm());
    } else if (state.view === 'done') {
      ui.title.textContent = 'You are in';
      ui.sub.textContent = '';
      ui.body.appendChild(doneView());
    }
  }

  /* --------------------------------------------------------------- views */

  function signupForm() {
    var name = field({ id: 'ng-name', name: 'name', label: 'Full name', autocomplete: 'name', placeholder: 'Your full name', value: state.name });
    var email = field({ id: 'ng-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', value: state.email });
    var pw = field({ id: 'ng-password', name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', placeholder: 'At least 8 characters' });
    var strength = h('div', { class: 'ng-strength', 'data-score': '0', 'aria-hidden': 'true' }, [h('i'), h('i'), h('i'), h('i')]);
    pw.node.insertBefore(strength, pw.err);
    pw.input.addEventListener('input', function () {
      strength.setAttribute('data-score', String(passwordScore(pw.input.value)));
    });


    var consent = h('input', { type: 'checkbox', id: 'ng-consent', name: 'consent' });
    var consentWrap = h('label', { class: 'ng-consent', for: 'ng-consent' }, [
      consent,
      h('span', {}, [
        document.createTextNode('I agree to the '),
        h('a', { href: './privacy.html', target: '_blank', rel: 'noopener', text: 'privacy note' }),
        document.createTextNode(': ' + BRAND + ' keeps my name and email to run my account, saves my practice history to it so it follows me between devices, and never sells or posts either.')
      ])
    ]);

    var error = formError();
    var btn = submitBtn('Create account');

    /* The consent line scrolls with the fields. Pinned with the button it sat on
       top of the last field on a phone and hid the field's own helper text. */
    var form = formShell([name.node, email.node, pw.node, consentWrap], [error, btn], 'on');

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ name: name, email: email, pw: pw });
      error.hidden = true;

      var fullName = name.input.value.trim().replace(/\s+/g, ' ');
      var mail = email.input.value.trim().toLowerCase();
      var pass = pw.input.value;
      var bad = false;

      if (fullName.length < 2) { setErr(name, 'Please write your name as it should appear.'); bad = true; }
      if (!validEmail(mail)) { setErr(email, 'Enter a valid email address.'); bad = true; }
      if (pass.length < 8) { setErr(pw, 'Use at least 8 characters.'); bad = true; }
      if (!consent.checked) { error.textContent = 'Please accept the privacy note to continue.'; error.hidden = false; bad = true; }
      if (bad) { var firstBad = ui.card.querySelector('[aria-invalid="true"]'); if (firstBad) firstBad.focus(); return; }

      state.email = mail;
      state.name = fullName;
      btn.setBusy(true); state.busy = true;
      try {
        var res = await client.auth.signUp({
          email: mail,
          password: pass,
          options: {
            data: {
              full_name: fullName,
              accepted_privacy_at: new Date().toISOString(),
              signup_source: 'web'
            }
          }
        });
        if (res.error) {
          if (String(res.error.message || '').toLowerCase().indexOf('already registered') !== -1) {
            setView('signin', { email: mail });
            return;
          }
          error.textContent = mapError(res.error);
          error.hidden = false;
          return;
        }
        /* Supabase hides whether an address exists: an existing account comes
           back as a user with no identities and no session. */
        if (res.data && res.data.user && Array.isArray(res.data.user.identities) && res.data.user.identities.length === 0) {
          setView('signin', { email: mail });
          return;
        }
        if (res.data && res.data.session) {
          state.session = res.data.session;
          await afterAuth();
          /* The account exists and the session is live, so the code is spent or refused from here on.
             Either answer is one line on the welcome screen, never a reason to start again. */
          return;
        }
        /* No session means the project wants the emailed code before the account can be used. The
           answer comes from the project, not from the flag in config.js, so the two can never be
           half on: if confirmation is on in the dashboard the code screen appears even if the flag
           is still false, and if it is off the signup has already signed the person in above. */
        setView('code', { email: mail });
        return;
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
      } finally {
        btn.setBusy(false); state.busy = false;
      }
    });

    return form;
  }

  /* ------------------------------------------------------------- one shell
     Every form on these four screens is built here: the fields scroll in their own box, the error
     and the button sit in a foot below it, and the spacing, the type scale and the error treatment
     are the same on all of them. A screen that lays itself out differently is how four screens
     stop reading as one product. */
  function formShell(fields, foot, autocomplete) {
    return h('form', { class: 'ng-form', novalidate: true, autocomplete: autocomplete || 'on' }, [
      h('div', { class: 'ng-fields' }, fields),
      h('div', { class: 'ng-foot' }, foot)
    ]);
  }

  function signinForm() {
    var email = field({ id: 'ng-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', value: state.email });
    var pw = field({ id: 'ng-password', name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password', placeholder: 'Your password' });
    var error = formError();
    var btn = submitBtn('Sign in');
    var foot = [error, btn];
    if (RECOVERY) {
      foot.push(h('p', { class: 'ng-alt' }, [
        h('button', {
          class: 'ng-link', type: 'button', text: 'Forgot your password?',
          onclick: function () { setView('recover', { email: email.input.value.trim().toLowerCase() }); }
        })
      ]));
    }
    var form = formShell([email.node, pw.node], foot);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ email: email, pw: pw });
      error.hidden = true;
      var mail = email.input.value.trim().toLowerCase();
      if (!validEmail(mail)) { setErr(email, 'Enter a valid email address.'); return; }
      if (!pw.input.value) { setErr(pw, 'Enter your password.'); return; }
      state.email = mail;
      btn.setBusy(true); state.busy = true;
      try {
        var res = await client.auth.signInWithPassword({ email: mail, password: pw.input.value });
        if (res.error) {
          var msg = String(res.error.message || '').toLowerCase();
          if (msg.indexOf('email not confirmed') !== -1) {
            /* The address has an account that never finished confirming. The server just said so,
               so the way forward is the code screen whatever the flag says, not a note to write to
               support about something the person can finish themselves. */
            setView('code', { email: mail });
            return;
          }
          error.textContent = mapError(res.error);
          error.hidden = false;
          return;
        }
        state.session = res.data.session;
        await afterAuth();
        /* Same road as sign-up: the code is handed to the redeem module once the session is live,
           and its answer is one line on the welcome screen. */
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
      } finally {
        btn.setBusy(false); state.busy = false;
      }
    });

    return form;
  }

  function recoverForm() {
    /* With no mailer there is nothing this screen could send, so it tells the truth and hands the
       person the address a human answers. With one (passwordRecoveryEnabled), it sends the link
       Supabase signs, and says the same thing whether or not the address has an account. */
    if (!RECOVERY) {
      var mailBtn = h('button', {
        class: 'ng-submit', type: 'button', text: 'Email ' + SUPPORT,
        onclick: function () { window.location.href = 'mailto:' + SUPPORT + '?subject=Password%20reset'; }
      });
      return formShell([], [
        h('p', { class: 'ng-alt' }, [document.createTextNode('Nobody can reset it from this page yet.')]),
        mailBtn,
        altLine('Remembered it?', 'Sign in', function () { setView('signin'); })
      ]);
    }

    /* The code step. A code, not a link: the reset has to work from a phone that opened the site
       in one browser and the mailbox in another, which is the ordinary case. The code lives one
       hour, works once, and the screen says both. */
    if (state.resetSent) return recoveryCodeForm();

    var email = field({ id: 'ng-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', value: state.email });
    var error = formError();
    var btn = submitBtn('Send the code');
    var form = formShell([email.node], [error, btn, altLine('Remembered it?', 'Sign in', function () { setView('signin'); })]);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ email: email });
      error.hidden = true;
      var mail = email.input.value.trim().toLowerCase();
      if (!validEmail(mail)) { setErr(email, 'Enter the email address on the account.'); return; }
      state.email = mail;
      btn.setBusy(true); state.busy = true;
      try {
        var res = await client.auth.resetPasswordForEmail(mail, { redirectTo: returnTo() });
        if (res.error) { error.textContent = mapError(res.error); error.hidden = false; return; }
        state.resetSent = true;
        render();
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
      } finally {
        btn.setBusy(false); state.busy = false;
      }
    });

    return form;
  }

  /* ------------------------------------------------ the reset code, then a new password
     The second step of "forgot your password": the code that arrived by email, checked with the
     one call Supabase has for it, then the new password twice on the screen after this one. A
     wrong or expired code is a sentence on the form and nothing else: the account is untouched
     and the code can be asked for again. */
  function recoveryCodeForm() {
    var code = field({ id: 'ng-rst-code', name: 'resetcode', label: 'Six-digit code', type: 'text', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: '8', placeholder: 'Six digits' });
    code.input.className += ' ng-code-input';
    var error = formError();
    var btn = submitBtn('Confirm the code');
    var status = h('p', { class: 'ng-sent', text: 'The code works once and expires in one hour.' });
    var again = h('button', { class: 'ng-link', type: 'button', text: 'Send a new code' });
    var back = h('button', {
      class: 'ng-link', type: 'button', text: 'Back to sign in',
      onclick: function () { state.resetSent = false; setView('signin'); }
    });
    var form = formShell([code.node], [error, btn, status,
      h('p', { class: 'ng-alt' }, [document.createTextNode('Nothing yet? Check your spam folder, or '), again]),
      h('p', { class: 'ng-alt' }, [back])]);

    again.addEventListener('click', async function () {
      if (state.busy) return;
      state.busy = true; again.disabled = true;
      try {
        var r = await client.auth.resetPasswordForEmail(state.email, { redirectTo: returnTo() });
        var wait = r && r.error ? waitMessage(r.error) : '';
        status.textContent = r && r.error
          ? (wait || 'We could not send another code just now. Try again in a minute.')
          : 'A new code is on its way. The one you already have stops working.';
      } catch (e) {
        var wait2 = waitMessage(e);
        status.textContent = wait2 || 'We could not send another code just now. Try again in a minute.';
      } finally {
        state.busy = false; again.disabled = false;
      }
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ code: code });
      error.hidden = true;
      var digits = code.input.value.replace(/\D/g, '');
      if (digits.length < 6 || digits.length > 8) { setErr(code, 'The code is six digits.'); return; }
      state.busy = true; btn.setBusy(true);
      try {
        var res = await client.auth.verifyOtp({ email: state.email, token: digits, type: 'recovery' });
        if (res.error) {
          var raw = String(res.error.message || '').toLowerCase();
          error.textContent = raw.indexOf('expired') !== -1
            ? 'That code has expired. Ask for a new one.'
            : 'That code is not right. Check the digits and try again.';
          error.hidden = false;
          return;
        }
        state.session = res.data && res.data.session ? res.data.session : state.session;
        state.verified = true;
        state.resetSent = false;
        setView('newpass');
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
      } finally {
        state.busy = false; btn.setBusy(false);
      }
    });

    return form;
  }

  /* ------------------------------------------------------------ the code screen
     The code keeps itself coming while the person is on this screen: one every minute, five at
     most, nothing at all while the tab is hidden. The counter is shared through localStorage so
     two tabs on the same address cannot each send and cancel the other's code out, and the quiet
     "Send a new code" line spends from the same five. It is only reachable when
     emailConfirmationEnabled is on: with the flag off nothing sends a code and no signup waits
     for one. */
  function codeForm() {
    var code = field({ id: 'ng-code', name: 'code', label: 'Six-digit code', type: 'text', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: '8', placeholder: 'Six digits' });
    code.input.className += ' ng-code-input';
    var error = formError();
    var btn = submitBtn('Confirm email');
    var status = h('p', { class: 'ng-sent' });
    var resend = h('button', { class: 'ng-link', type: 'button', text: 'Send a new code' });
    var note = h('p', { class: 'ng-alt' }, [document.createTextNode('Nothing yet? '), resend]);
    var form = formShell([code.node], [error, btn, status, note]);

    state.codeUI = { code: code, error: error, btn: btn, resend: resend, note: note, status: status };
    state.tries = 0;
    state.dirty = false;
    var already = readSends(state.email);
    state.sentLabel = (already.auto + already.manual) > 0 ? NEWER : 'Code sent';
    rememberPending(state.email);
    paintCode();

    /* Anything typed pauses the automatic sends until the minute after they stop typing, and
       clears the last complaint: they are answering it. */
    code.input.addEventListener('input', function () {
      state.dirty = true;
      error.textContent = '';
      error.hidden = true;
    });

    resend.addEventListener('click', function () {
      if (state.busy || resend.disabled) return;
      sendCode('manual');
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy || state.tries >= TRIES_MAX) return;
      clearErrs({ code: code });
      error.hidden = true;
      var digits = code.input.value.replace(/\D/g, '');
      if (digits.length < 6 || digits.length > 8) { setErr(code, 'The code is six digits.'); return; }
      /* Trying a code is activity: nothing is sent under their fingers while they wait. */
      state.dirty = true;
      btn.setBusy(true); state.busy = true;
      try {
        /* 'email' is Supabase's catch-all for a six-digit code sent to an address. */
        var res = await client.auth.verifyOtp({ email: state.email, token: digits, type: 'email' });
        if (res.error) {
          var raw = String(res.error.message || '').toLowerCase();
          if (raw.indexOf('rate limit') !== -1 || raw.indexOf('too many') !== -1 || raw.indexOf('429') !== -1) {
            state.tries = TRIES_MAX;
            paintCode('Too many tries. Ask for a new code.');
            return;
          }
          state.tries += 1;
          paintCode(state.tries >= TRIES_MAX
            ? 'Too many tries. Ask for a new code.'
            : raw.indexOf('expired') !== -1
              ? EXPIRED
              : NOT_RIGHT);
          /* A failed attempt is the one thing that earns an immediate fresh code, because the
             code they hold may be the stale one. The fifth failure is where it stops: the box
             closes and a new code has to be asked for by hand. */
          if (state.tries < TRIES_MAX && autoLeft() > 0) sendCode('auto');
          return;
        }
        state.session = res.data.session;
        forgetPending();
        await afterAuth();
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
      } finally {
        btn.setBusy(false); state.busy = false;
        /* setBusy(false) hands the button back; paintCode decides whether it may be pressed. */
        paintCode();
      }
    });

    return form;
  }

  /* The line under the button and the state of the two controls, in one place, so the screen can
     be repainted after a send without rebuilding the form under the person's fingers. */
  function paintCode(message) {
    var ui = state.codeUI;
    if (!ui) return;
    var left = manualLeft();
    ui.resend.disabled = left <= 0;
    ui.resend.hidden = left <= 0;
    /* Where it will sometimes land: a mailbox provider sending on behalf of the site is not the
       same as the site's own domain, so say the word spam rather than leave her guessing. */
    ui.note.firstChild.nodeValue = left > 0 ? 'Nothing yet? Check your spam folder, or ' : 'No more codes for now. Check your spam folder.';
    ui.status.textContent = state.sentLabel || 'Code sent';
    if (state.tries >= TRIES_MAX) {
      ui.btn.disabled = true;
      ui.btn.setAttribute('aria-disabled', 'true');
    } else {
      ui.btn.disabled = false;
      ui.btn.removeAttribute('aria-disabled');
    }
    if (message) {
      ui.error.textContent = message;
      ui.error.hidden = false;
    }
  }

  /* ------------------------------------------------------------ sending the code
     The first code goes out with the signup itself, inside the same request, so the person is
     waiting on the mail server and not on anything here. After that the screen keeps the code
     alive on its own: a fresh one at one, two and three minutes, three in total, and nothing
     after that until a day has passed. Nothing is sent while the person is typing or has just
     tried a code, because a new code invalidates the one already in their inbox and a person
     typing the older one would be rejected with attempts burned. A failed attempt is the one
     case that earns an immediate resend. The counter is shared through localStorage so two tabs
     on one address cannot each send and cancel the other's code out. */
  var SEND_KEY = 'nursegulf-code-sends';
  var PENDING_KEY = 'nursegulf-code-pending';
  /* A new code kills the one already in the inbox, so a send the person did not ask for has to
     say so. Two sentences, used wherever a code replaces an earlier one. */
  var NEWER = 'New code sent. The older one no longer works.';
  var EXPIRED = 'That code has expired or been replaced. Use the newest code we sent, or send yourself a new one.';
  var NOT_RIGHT = 'That code is not right. If we sent you a newer code, use that one.';

  var SEND_EVERY_MS = 60 * 1000;              /* one fresh code a minute */
  var AUTO_MAX = 3;                           /* at 60, 120 and 180 seconds, then stop */
  var MANUAL_MAX = 3;                         /* the quiet fallback, counted on its own */
  var SEND_WINDOW_MS = 24 * 60 * 60 * 1000;   /* a day after the first send, the three come back */
  var TRIES_MAX = 5;                          /* wrong codes against one code before the box closes */

  function readSends(email) {
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem(SEND_KEY) || 'null'); } catch (e) { rec = null; }
    if (!rec || rec.email !== email || !(Date.now() - rec.windowStart < SEND_WINDOW_MS)) {
      return { email: email, windowStart: Date.now(), auto: 0, manual: 0, lastAt: 0 };
    }
    return rec;
  }

  function writeSends(rec) {
    try { localStorage.setItem(SEND_KEY, JSON.stringify(rec)); } catch (e) { /* private mode */ }
  }

  function autoLeft() { return Math.max(0, AUTO_MAX - readSends(state.email).auto); }
  function manualLeft() { return Math.max(0, MANUAL_MAX - readSends(state.email).manual); }

  function startAuto() {
    stopAuto();
    if (state.view !== 'code' || !state.email) return;
    var rec = readSends(state.email);
    /* The signup's own code is the one on its way; the first automatic one is a minute from now. */
    if (!rec.lastAt) { rec.lastAt = Date.now(); writeSends(rec); }
    auto.timer = setInterval(autoTick, 1000);
  }

  function stopAuto() {
    if (auto.timer) { clearInterval(auto.timer); auto.timer = null; }
  }

  function autoTick() {
    if (state.view !== 'code' || !state.email) { stopAuto(); return; }
    /* A hidden tab sends nothing: one abandoned tab must not eat the quota real signups need. */
    if (document.visibilityState === 'hidden') return;
    var rec = readSends(state.email);
    if (rec.auto >= AUTO_MAX) { stopAuto(); paintCode(); return; }
    if (Date.now() - rec.lastAt < SEND_EVERY_MS) return;
    /* Typed anything, or tried a code, since the last one went out: this minute is theirs. The
       clock moves on without sending, so the next look is a minute from now, and by then the
       typing is a minute old and a fresh code is welcome again. */
    if (state.dirty) { rec.lastAt = Date.now(); writeSends(rec); state.dirty = false; return; }
    sendCode('auto');
  }

  async function sendCode(why) {
    if (!state.email) return false;
    var rec = readSends(state.email);
    var key = why === 'manual' ? 'manual' : 'auto';
    if (rec[key] >= (key === 'manual' ? MANUAL_MAX : AUTO_MAX)) { paintCode(); return false; }
    /* Claim the send before the request, so a second tab reading the same record does not send a
       second code for the same minute and cancel the first one out. */
    rec[key] += 1;
    rec.lastAt = Date.now();
    writeSends(rec);
    state.dirty = false;
    paintCode();
    try {
      var res = await client.auth.resend({ type: 'signup', email: state.email });
      if (res.error) {
        var back = readSends(state.email);
        back[key] = Math.max(0, back[key] - 1);
        writeSends(back);
        paintCode(why === 'manual' ? mapError(res.error) : '');
        return false;
      }
      /* A code the person asked for by hand reopens the box; one the site sends on its own does
         not, or five wrong tries could never close it. */
      if (key === 'manual') {
        state.tries = 0;
        var ui = state.codeUI;
        if (ui) { ui.error.textContent = ''; ui.error.hidden = true; }
      }
      state.sentLabel = NEWER;
      paintCode();
      return true;
    } catch (err) {
      var back2 = readSends(state.email);
      back2[key] = Math.max(0, back2[key] - 1);
      writeSends(back2);
      paintCode(why === 'manual' ? mapError(err) : '');
      return false;
    }
  }

  /* A refresh in the middle of the code step comes back to the code step, in this tab only, for a
     day. Closing the dialog forgets it. */
  function rememberPending(email) {
    try { sessionStorage.setItem(PENDING_KEY, JSON.stringify({ email: email, at: Date.now() })); } catch (e) {}
  }

  function forgetPending() {
    try { sessionStorage.removeItem(PENDING_KEY); } catch (e) {}
  }

  function pendingEmail() {
    var p = null;
    try { p = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null'); } catch (e) { p = null; }
    if (!p || !p.email || !(Date.now() - p.at < SEND_WINDOW_MS)) return '';
    return p.email;
  }

  function newPasswordForm() {
    var pw = field({ id: 'ng-password', name: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', placeholder: 'At least 8 characters' });
    var pw2 = field({ id: 'ng-password2', name: 'password2', label: 'Repeat it', type: 'password', autocomplete: 'new-password', placeholder: 'Same again' });
    var error = formError();
    var btn = submitBtn('Save password');
    var form = formShell([pw.node, pw2.node], [error, btn]);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ pw: pw, pw2: pw2 });
      if (pw.input.value.length < 8) { setErr(pw, 'Use at least 8 characters.'); return; }
      if (pw.input.value !== pw2.input.value) { setErr(pw2, 'The two passwords do not match.'); return; }
      state.busy = true; btn.setBusy(true);
      try {
        var res = await client.auth.updateUser({ password: pw.input.value });
        if (res.error) { error.textContent = mapError(res.error); error.hidden = false; return; }
        await afterSignIn();
      } catch (err) {
        error.textContent = mapError(err); error.hidden = false;
      } finally { state.busy = false; btn.setBusy(false); }
    });
    return form;
  }

  function doneView() {
    var name = firstName(displayName());
    return h('div', { class: 'ng-done' }, [
      h('div', { class: 'ng-badge', html: ICON_CHECK }),
      h('h3', { text: name ? 'Welcome, ' + name : 'Welcome' }),
      h('p', { text: 'Your account is ready. You stay signed in on this device, so you will not be asked again.' }),
      h('button', { class: 'ng-submit', type: 'button', text: 'Start practising', onclick: function () { finishDialog(); } })
    ]);
  }

  /* -------------------------------------------------------------- session */

  async function afterSignIn(opts) {
    var done = opts || {};
    if (!done.profileLoaded) await loadProfile();
    touchLastSeen();
    renderChip();
    state.view = 'done';
    render();
    toast('Signed in as ' + (firstName(displayName()) || state.email));
    /* Take this device's progress up to the account, and bring the account's
       progress down to this device. The merge is announced so the screens already on
       screen re-read it: a write to localStorage alone is invisible to them. */
    pullProgress().then(function (changed) { if (changed) announceStore(); });
    loadEntitlement();
    if (!done.accessLoaded) loadAccess();
  }

  function finishDialog() {
    var pending = state.pending;
    state.pending = null;
    closeDialog();
    replay(pending);
  }

  /* What the person aimed at, done now that they are signed in. One implementation, so the
     control that was held during the session probe and the control held behind the card behave
     the same way when the card closes. */
  function replay(el) {
    if (!el || !el.isConnected) return;
    state.replay = true;
    try { el.click(); } catch (e) { /* element went away */ }
    setTimeout(function () { state.replay = false; }, 60);
  }

  function replayPending() {
    var pending = state.pending;
    state.pending = null;
    replay(pending);
  }

  function openDialog(view, opts) {
    /* Where the keyboard was before the dialog took over. Closing used to leave focus on <body>,
       so a keyboard user who opened Sign in had to tab in from the top of the page again. */
    state.lastFocus = document.activeElement;
    state.view = view || 'signup';
    ui.overlay.hidden = false;
    render();
    requestAnimationFrame(function () { ui.overlay.setAttribute('data-open', 'true'); });
    document.documentElement.style.overflow = 'hidden';
    var first = ui.card.querySelector('input:not([type=hidden])');
    if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }, 60);
  }

  function closeDialog() {
    ui.overlay.removeAttribute('data-open');
    document.documentElement.style.overflow = '';
    state.pending = null;
    /* Closing is leaving the step: the timer stops and a refresh does not come back to it. */
    stopAuto();
    state.codeUI = null;
    state.sentLabel = '';
    forgetPending();
    setTimeout(function () {
      if (!ui.overlay.getAttribute('data-open')) ui.overlay.hidden = true;
      var back = state.lastFocus;
      state.lastFocus = null;
      if (back && back.focus && document.contains(back)) {
        try { back.focus({ preventScroll: true }); } catch (e) { try { back.focus(); } catch (e2) {} }
      }
    }, 180);
  }

  /* ----------------------------------------------------------- account chip */

  var chipWatch = null;

  function chipHost() {
    return document.querySelector('header.top .top-in') || document.querySelector('header.top') || null;
  }

  /* The app renders its header after this module starts, and re-renders it as
     the visitor moves around, so the chip is placed and kept in place rather
     than appended once. */
  function mountChip(chip) {
    var host = chipHost();
    if (host) {
      chip.classList.remove('ng-auth-user--float');
      if (chip.parentElement !== host) host.appendChild(chip);
      return true;
    }
    if (!chip.isConnected) {
      chip.classList.add('ng-auth-user--float');
      document.body.appendChild(chip);
    }
    return false;
  }

  function watchChip() {
    if (chipWatch) return;
    chipWatch = setInterval(function () {
      if (!state.session) { clearInterval(chipWatch); chipWatch = null; return; }
      if (ui.chip) mountChip(ui.chip);
    }, 1000);
  }

  function renderChip() {
    var existing = document.querySelector('.ng-auth-user');
    if (!state.session || !state.verified) {
      if (existing) existing.remove();
      if (chipWatch) { clearInterval(chipWatch); chipWatch = null; }
      return;
    }
    var name = displayName();
    var chip = existing || h('button', { class: 'ng-auth-user', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    chip.innerHTML = '';
    chip.appendChild(h('span', { class: 'ng-avatar', text: initials(name) }));
    chip.appendChild(h('span', { class: 'ng-auth-user-name', text: firstName(name) || 'Account' }));
    chip.setAttribute('aria-label', 'Account: ' + (name || state.email));
    if (!existing) {
      chip.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        toggleMenu(chip);
      });
    }
    ui.chip = chip;
    mountChip(chip);
    watchChip();
  }

  function toggleMenu(chip) {
    if (ui.menu && !ui.menu.hidden) { closeMenu(); return; }
    if (!ui.menu) {
      ui.menu = h('div', { class: 'ng-menu ng-root', role: 'menu', hidden: true });
      document.body.appendChild(ui.menu);
      document.addEventListener('click', function (e) {
        if (ui.menu && !ui.menu.hidden && !ui.menu.contains(e.target) && e.target !== chip && !chip.contains(e.target)) closeMenu();
      }, true);
    }
    ui.menu.innerHTML = '';
    /* The address is one line, cut with an ellipsis, never wrapped: a real
       address is longer than this panel, and wrapping it added a second line
       that changed the panel's height after it had been placed. The full
       address stays available as the tooltip. */
    var emailText = state.email || (state.session && state.session.user.email) || '';
    var metaRow = h('div', { class: 'ng-menu-meta' }, [
      h('b', { text: displayName() || 'Your account' })
    ]);
    var emailLine = h('span', { text: emailText });
    emailLine.title = emailText;
    metaRow.appendChild(emailLine);
    ui.menu.appendChild(metaRow);
    ui.menu.appendChild(h('button', {
      type: 'button', role: 'menuitem', text: 'Sign out',
      onclick: function () { closeMenu(); doSignOut(); }
    }));
    ui.menu.hidden = false;
    placeMenu(chip);
    /* The panel is measured when it is shown, but its height is not final
       then. A row can be appended to it later, and the email wraps onto a
       second line once the font has loaded: measured 111px, ended up 129px,
       and the extra 18px landed on top of the chip the panel hangs from. So
       watch the panel's own box and place it again whenever that box changes,
       whatever changed it. */
    if (typeof ResizeObserver === 'function') {
      if (ui.menuWatch) ui.menuWatch.disconnect();
      ui.menuWatch = new ResizeObserver(function () {
        if (!ui.menu || ui.menu.hidden) return;
        placeMenu(ui.chip && ui.chip.isConnected ? ui.chip : chip);
      });
      ui.menuWatch.observe(ui.menu);
    }
    chip.setAttribute('aria-expanded', 'true');
  }

  /* The panel is measured, not guessed at. A fixed box placed from an offset
     that assumes a height lands off the screen on the phone it was not
     measured on: at 800 tall the old code left the last row at y=836, under
     the bottom edge, where a fixed element cannot be scrolled into reach.
     So it is placed under the chip when there is room and above it when
     there is not, then clamped into the visual viewport. It is called again
     whenever the panel's contents change, so the height it is placed by is
     the height it ends up with. */
  function placeMenu(chip) {
    if (!ui.menu) return;
    var rect = chip.getBoundingClientRect();
    var w = 232;
    var left = Math.min(Math.max(8, rect.right - w), window.innerWidth - w - 8);
    var vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    var gap = 8;
    ui.menu.style.maxHeight = Math.max(120, vh - gap * 2) + 'px';
    var mh = ui.menu.getBoundingClientRect().height;
    var below = rect.bottom + gap;
    var above = rect.top - mh - gap;
    var top = (below + mh <= vh - gap || above < gap) ? below : above;
    top = Math.min(Math.max(gap, top), Math.max(gap, vh - mh - gap));
    ui.menu.style.left = left + 'px';
    ui.menu.style.top = top + 'px';
  }

  function closeMenu() {
    if (ui.menuWatch) { ui.menuWatch.disconnect(); ui.menuWatch = null; }
    if (ui.menu) ui.menu.hidden = true;
    if (ui.chip) ui.chip.setAttribute('aria-expanded', 'false');
  }

  /* The one sign-out, run by the account chip's menu and by the Account row in the More sheet, so
     the two cannot drift apart: the session goes, the account's copy stops being this browser's
     label, and every screen that reads the account state hears about it at once. */
  async function doSignOut() {
    await client.auth.signOut();
    state.session = null; state.profile = null; state.verified = false;
    forgetAccess();
    progressReady = false; progressState = 'idle';
    saveFailed = false; pendingSave = false; failedSource = '';
    setPhase('out');
    renderChip();
    paintAllowance();
    toast('Signed out');
  }

  function toast(text) {
    var node = document.querySelector('.ng-toast');
    if (!node) {
      node = h('div', { class: 'ng-toast ng-root', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(node);
    }
    node.textContent = text;
    node.setAttribute('data-show', 'true');
    clearTimeout(node._t);
    node._t = setTimeout(function () { node.removeAttribute('data-show'); }, 2600);
  }

  /* -------------------------------------------------------- progress handover */

  /* The app keeps everything in localStorage under one key: answers, finished
     mocks and the mistakes collection. Signing in copies that store to the
     account and merges back whatever is already there, so a new device opens
     with the person's history instead of an empty page. */
  var PROGRESS_KEY = 'ng.store.v2';
  /* Which account the local store belongs to. No value means the answers were
     recorded on this browser before anyone signed in. It is what stops two
     accounts on one browser from ever seeing or receiving each other's work. */
  var OWNER_KEY = 'ng.store.owner';
  var pushTimer = null;
  /* The account's copy as this device last saw it. It is what lets a blank device copy be told
     apart from a person who deleted their own work. */
  var cloudSnapshot = null;

  function readOwner() { try { return localStorage.getItem(OWNER_KEY) || ''; } catch (e) { return ''; } }
  function writeOwner(uid) {
    try { if (uid) localStorage.setItem(OWNER_KEY, uid); else localStorage.removeItem(OWNER_KEY); } catch (e) {}
  }

  function readLocalStore() {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null'); } catch (e) { return null; }
  }

  function writeLocalStore(value) {
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
  }

  /* A store write the code makes for itself is not a change to save. pullProgress
     writes the merged copy and then saves it once; without this the watcher armed
     a second save of the same row 800 ms later, which is the pair of upserts a
     plain page load used to send. */
  var selfWrite = 0;
  function writeStoreQuietly(value) {
    selfWrite++;
    try { writeLocalStore(value); } finally { selfWrite--; }
  }

  function storeIsEmpty(s) {
    if (!s) return true;
    return !Object.keys(s.answers || {}).length && !(s.mocks || []).length && !Object.keys(s.mistakes || {}).length;
  }

  function mergeStore(local, cloud) {
    var a = local || {}, b = cloud || {};
    var out = { track: a.track || b.track || 'gulf', answers: {}, mocks: [], mistakes: {}, last: a.last || b.last || null };

    /* The answer that is further along wins, and the account wins a tie.
       A correct answer beats a wrong attempt whatever the clock says, an
       answer beats no answer, and a local answer never replaces an account
       answer that is already at least as good as it. That last part is what
       makes signing in twice on the same browser safe: the second sign-in can
       only ever move an answer forward. */
    var answers = {};
    Object.keys(a.answers || {}).forEach(function (id) { if (a.answers[id]) answers[id] = a.answers[id]; });
    Object.keys(b.answers || {}).forEach(function (id) {
      var cloud = b.answers[id];
      if (!cloud) return;
      var local = answers[id];
      if (!local) { answers[id] = cloud; return; }
      if (!cloud.ok && local.ok) { answers[id] = local; return; }
      /* The account wins a tie. The chosen option is kept from whichever copy has one: it is what
         lets an item open on its graded state, and an older copy that lacks it is not a better
         record, only an earlier one. */
      answers[id] = (cloud.pick == null && local.pick != null)
        ? { ok: cloud.ok, at: cloud.at, pick: local.pick }
        : cloud;
    });
    out.answers = answers;

    var seen = {};
    (b.mocks || []).concat(a.mocks || []).forEach(function (m) {
      if (!m) return;
      var k = [m.at, m.score, m.total, m.label].join('|');
      if (seen[k]) return;
      seen[k] = 1;
      out.mocks.push(m);
    });
    out.mocks.sort(function (x, y) { return (x.at || 0) - (y.at || 0); });

    var mistakes = {};
    [b.mistakes, a.mistakes].forEach(function (src) {
      Object.keys(src || {}).forEach(function (id) {
        var m = src[id];
        if (!m) return;
        var have = mistakes[id];
        if (!have) {
          mistakes[id] = {
            track: m.track, wrong: m.wrong || 0, days: (m.days || []).slice(),
            lastCorrectAt: m.lastCorrectAt || 0, lastWrongAt: m.lastWrongAt || 0, firstAt: m.firstAt || 0
          };
          return;
        }
        have.wrong = Math.max(have.wrong, m.wrong || 0);
        have.days = Array.from(new Set(have.days.concat(m.days || []))).sort();
        have.lastCorrectAt = Math.max(have.lastCorrectAt, m.lastCorrectAt || 0);
        have.lastWrongAt = Math.max(have.lastWrongAt, m.lastWrongAt || 0);
        have.firstAt = Math.min(have.firstAt || m.firstAt || 0, m.firstAt || have.firstAt || 0);
      });
    });
    out.mistakes = mistakes;
    return out;
  }

  /* A write the server refuses as unauthenticated is the one honest signal that the session in
     this browser is dead - signed out somewhere else, or its token revoked. Nothing else is
     allowed to end a session: a request that gets no answer at all is a network problem, and an
     offline reader keeps the session they have. */
  function isAuthFailure(err) {
    if (!err) return false;
    var status = err.status || err.statusCode || 0;
    if (status === 401) return true;
    return /jwt|token|unauthor|expired/i.test(String(err.message || err.code || ''));
  }

  var rechecking = false;
  async function recheckSession() {
    if (rechecking) return;
    rechecking = true;
    try {
      /* getUser asks the server, which is the point: getSession would answer out of storage and
         tell us what we already believe. */
      var res = await client.auth.getUser();
      var err = res && res.error;
      if (!err) return;                       /* the server still knows this session */
      var status = err.status || err.statusCode || 0;
      /* No status is no answer: a fetch that never reached the server says nothing about the
         token, so an offline reader is left signed in with the save held. */
      if (!status) return;
      if (status === 401 || isAuthFailure(err)) endDeadSession();
    } catch (e) {
      /* offline or blocked: not a verdict, keep the session */
    } finally { rechecking = false; }
  }

  /* The session the server has already rejected. Ending it locally rather than by signOut():
     a signOut posts to the server, and a request that just failed is not one to send again. */
  async function endDeadSession() {
    try { await client.auth.signOut({ scope: 'local' }); } catch (e) { /* storage blocked */ }
    state.session = null; state.profile = null; state.verified = false;
    forgetAccess();
    progressReady = false; progressState = 'idle';
    saveFailed = false; pendingSave = false; failedSource = '';
    setPhase('out');
    renderChip();
    paintAllowance();
    toast('Your sign-in has expired. Sign in again and your answers go with you.');
  }

  async function pushProgress(attempt) {
    if (!state.session || !state.verified) return;
    var uid = state.session.user.id;
    var owner = readOwner();
    /* Another account's answers are never sent up, not even in the moment
       between signing in and the handover finishing. */
    if (owner && owner !== uid) return;
    var data = readLocalStore();
    if (!data) return;
    /* A blank store is a device that lost its copy, not a person who deleted their work: nothing on
       the site clears progress, so a blank store is never worth sending up. When the account has a
       copy, the device is repaired from it; when this device has not read the account yet, the blank
       store is simply left alone and the read that is already on its way fills it in. */
    if (storeIsEmpty(data)) {
      if (cloudSnapshot && !storeIsEmpty(cloudSnapshot)) {
        writeLocalStore(cloudSnapshot);
        writeOwner(uid);
        announceStore();
      }
      return;
    }
    var res = await client.from('progress').upsert({
      user_id: uid,
      data: data,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });
    if (res.error) {
      if (window.console) console.warn('[NurseGulf] progress save failed', res.error.message);
      /* The answers are on this device and not on the account yet. That is what a failed read
         means too, and the screens already label it that way, so the same state is set here:
         a reader whose saves are failing is told, not left with a console line. */
      saveFailed = true;
      pendingSave = true;
      if (!failedSource) failedSource = 'save';
      setProgressState('failed');
      /* A refused token is not retried: asking again with the same dead session only writes
         the same failure. Ask the server who we are instead, and let that answer decide. */
      if (isAuthFailure(res.error)) { recheckSession(); return; }
      /* One retry: an answer that failed to save on a bad moment is still an
         answer the person believes was saved. The held save is not dropped when the retry
         misses - the connection coming back takes it up (see the online listener below). */
      if (saveRetryTimer) clearTimeout(saveRetryTimer);
      if ((attempt || 0) < 1) saveRetryTimer = setTimeout(function () { saveRetryTimer = null; pushProgress((attempt || 0) + 1); }, 4000);
      return;
    }
    pendingSave = false;
    if (saveRetryTimer) { clearTimeout(saveRetryTimer); saveRetryTimer = null; }
    if (saveFailed) {
      saveFailed = false;
      if (failedSource === 'save') { failedSource = ''; setProgressState('ready'); }
    }
    cloudSnapshot = data;
    writeOwner(uid);
  }

  /* The screens draw from the store in memory, so a merge that only wrote
     localStorage stayed invisible until the next reload. That was the whole of
     the defect this replaces: the account held the answers and the page went on
     drawing the empty copy it had been born with, on the same device and on a
     second one. The merge is announced now and the screens re-read it. */
  function announceStore() {
    try { window.dispatchEvent(new Event('ng:store-external')); } catch (e) { /* no window */ }
  }

  /* A store left behind by a different account is kept, not merged and not
     deleted, in case that person signs back in on this browser. */
  function holdAside(owner, store) {
    if (!store) return;
    try { localStorage.setItem('ng.store.held.' + owner, JSON.stringify(store)); } catch (e) { /* storage blocked */ }
  }

  function blankStore() { return { track: 'gulf', answers: {}, mocks: [], mistakes: {} }; }

  async function pullProgress() {
    if (!state.session || !state.verified) return false;
    var uid = state.session.user.id;
    setProgressState('loading');
    var res = await client.from('progress').select('data').eq('user_id', uid).maybeSingle();
    if (res.error) {
      if (window.console) console.warn('[NurseGulf] progress read failed', res.error.message);
      /* The account could not be read. This device's copy still works, and the
         analytics screen keeps saying so rather than labelling it the account's. */
      failedSource = 'read';
      setProgressState('failed');
      return false;
    }
    var cloud = res.data && res.data.data;
    cloudSnapshot = cloud || null;
    var owner = readOwner();
    var local = readLocalStore();
    var foreign = !!(owner && owner !== uid);
    if (foreign) {
      holdAside(owner, local);
      local = null;
    }
    if (!cloud) {
      if (local) {
        /* Answers recorded here before sign-in move into the account. */
        writeOwner(uid);
        await pushProgress();
      } else {
        if (foreign) writeLocalStore(blankStore());
        writeOwner(uid);
      }
      setProgressState('ready');
      return false;
    }
    var merged = mergeStore(local, cloud);
    var before = JSON.stringify(local || null);
    var after = JSON.stringify(merged);
    writeStoreQuietly(merged);
    writeOwner(uid);
    await pushProgress();
    if (failedSource === 'read') failedSource = '';
    setProgressState('ready');
    return before !== after;
  }

  /* A save that is still waiting when the tab goes away is a save the person
     believes happened, and a hidden tab's timers are throttled to a crawl. So
     the queue is flushed on the way out, not left to a timer that will not run. */
  function flushPush() {
    if (!pushTimer) return;
    clearTimeout(pushTimer);
    pushTimer = null;
    pushProgress();
  }

  /* A save the caller can wait for. The app records an answer and then asks the database for that
     item's key; the key is served only when the account already holds the answer, so the save has
     to land before the ask, not 800ms after it. */
  async function pushNow() {
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    await pushProgress();
    return true;
  }

  function queuePush() {
    clearTimeout(pushTimer);
    /* 800ms, not 2.5s: an answer followed by a tap on another page is the
       ordinary way through this site, and the wait was most of what got lost. */
    pushTimer = setTimeout(function () { pushTimer = null; pushProgress(); }, 800);
  }

  /* The app saves through localStorage.setItem, so one wrapper is enough to
     notice every answer and every finished mock. */
  (function watchStore() {
    try {
      var real = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function (key, value) {
        real(key, value);
        if (key === PROGRESS_KEY && state.session && state.verified && !selfWrite) queuePush();
      };
    } catch (e) { /* storage blocked */ }
  })();

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushPush();
  });
  window.addEventListener('pagehide', flushPush);
  /* A save held from a dead connection goes up when the connection comes back, without the
     reader redoing the answer. One timer and a drop is how an answer disappeared. */
  window.addEventListener('online', function () { if (pendingSave) pushProgress(); });

  /* ------------------------------------------------------------ interaction gate */

  /* The gate is ON, and this one boolean is the whole of it: the owner's
     instruction is that the site opens as it does now, and the moment anyone
     interacts with anything it asks them to create an account or sign in.
     Browsing stays open - the header, both navs, links and the legal pages are
     exempt below - and everything that uses the site asks. Flip this to false
     and the site is exactly as open as it was before, with no other change. */
  var GATE_ON = true;
  var FREE_ITEMS = 10;
  /* The anonymous allowance is off. A visitor who could practise without limit
     yesterday must not be stopped after ten questions today: the account buys saved
     progress, the analytics and the mock exam, and those are worth signing up for on
     their own. The counter, the wall and the "free items used" offer all hang off this
     one flag, so turning it back on is this line and nothing else. */
  var ANON_FREE_CAP = false;

  /* The simulator is playable without an account, and this flag is the whole of that
     decision. Nurses arrive here from a video or an article; if the first thing they meet
     is a sign-up form they never find out what the thing is, and the simulator is the one
     part of the site that has to show itself before it asks for anything. So on the sim
     page the gate does not intercept a click: every control works signed out. An account
     is still what carries anything forward - a saved run, a debrief kept - and everything
     outside the sim is gated exactly as before. Set GATE_SIM back to true to put the sim
     behind the gate again; that is the only line that has to change. */
  var GATE_SIM = false;
  function onSimPage() {
    try { return /\/sim(\/|$)/.test(location.pathname); } catch (e) { return false; }
  }

  var INTERACTIVE = 'button, a[href], input, select, textarea, label[for], label.iv-opt, summary, [role="button"], [role="tab"], [role="link"], [contenteditable="true"], [onclick], [tabindex]';
  /* The footer is not the gate's business. The privacy note and the credits page are the two
     things a visitor has to be able to open without an account - the licence on the 3D models
     requires the credit to be reachable - and they are the only interactive things down there. */
  var OWN_UI = '.ng-root, .ng-auth-user, .ng-menu, .ng-toast, .ng-free, .foot';

  /* Where the visitor is, from the hash route or from the real path the app
     writes when it turns a fragment into a page. Both forms are live. */
  function routeName() {
    var raw = '';
    try { raw = String(location.hash || '').replace(/^#\/?/, ''); } catch (e) { raw = ''; }
    if (!raw) {
      try { raw = String(location.pathname || '').replace(/^.*?\/nursegulf\//, ''); } catch (e) { raw = ''; }
    }
    /* Leading slashes are not a segment. On pages.dev the path is '/plan/', so the prefix strip
       above does not match, the split gives ['', 'plan'] and the first segment was the empty string -
       routeName() returned '' for every route on that host, gatedHere() was true everywhere, and the
       route exemptions below never matched. github.io hid it because '/nursegulf/plan/' strips to
       'plan'. Strip both ends and drop empty segments, so '/plan/' and '/nursegulf/plan/' both give
       'plan'. */
    raw = raw.replace(/^\/+/, '').replace(/\/+$/, '').toLowerCase();
    return raw.split('/').filter(Boolean)[0] || '';
  }

  /* The allowance is the answers this browser has recorded, which is exactly
     what an account would have kept for them. */
  function freeUsed() {
    var s = readLocalStore();
    return s && s.answers ? Object.keys(s.answers).length : 0;
  }

  function allowanceLeft() { return ANON_FREE_CAP ? Math.max(0, FREE_ITEMS - freeUsed()) : Infinity; }

  /* Every interaction asks, on every page, as the owner asked: browsing stays
     open (the header, both navs, links and the legal pages), using the site
     asks. Signed in is the only condition: there is no code to wait for. */
  function gatedHere() {
    if (state.session) return false;
    var r = routeName();
    /* The CV check runs entirely in the browser: it reads a file the visitor chose, writes nothing
       to an account and needs no session, and the page says so. Asking for an account before a
       signed-out visitor can even choose a file is a wall in front of the reading, which is the one
       thing this gate is not for. Exempting the route rather than adding selectors also covers any
       control the page grows later. */
    /* The plan builder is three questions and a page of links, and it writes nothing to an account:
       the answers go in the query string so the plan can be sent to a classmate. Gating it would put
       an account card in front of the one thing a signed-out student came for. Exempted by route so
       any control the page grows later is covered too. */
    if (r === 'privacy' || r === 'credits' || r === 'cv' || r === 'plan') return false;
    return true;
  }

  /* Browsing is free. Reading the site never asks for an account: the chrome that
     moves a person between pages, links out, the footer, and the jobs board's
     country grid. What asks is the thing that needs an account to work at all -
     a question option, a timed mock that has to be resumed, a form, a code to
     redeem. A wall in front of the reading loses the reader. The jobs list goes with the
     country grid: a vacancy whose requisitions only open behind a sign-up is a section that
     does not work for the nurse reading it. Nothing in the list writes to an account - its
     only write-shaped control is the dead-link report, which is a mailto link. */
  /* .practice-bar is the section filter row on /practice/ - "all sections", "adult nursing",
     "maternal-child" and the rest. It was the one control on the practice page that the gate
     swallowed, and filtering a list is browsing: a reader choosing which section to look at is not
     practising, and asking for an account there put the card in front of the list itself. The
     controls that start a question are not in this list and stay gated. */
  /* .iv-grid is the interview hub: the grid of hospital cards and the general sets. The page says
     "Reading the answers is free. Test yourself needs an account", and the sets are readable signed
     out at their own URLs - but the card that leads to that reading was a wall, because the grid was
     the one browsing surface missing from this list. Adding the grid exempts the cards only: the
     collection page and its Test yourself tab are outside .iv-grid and stay gated, which is what the
     sentence on the page promises. */
  var BROWSING = 'header.top, nav.tabbar, nav.nav-d, .foot, a[href], .jobs-grid, .job-list, .sec-tabs, .fund-row, .jobs-filters, .sch-card, .sch-list, .sch-detail, .books-filters, .ui-empty-actions, [data-browse], .jobs-tracks, button.jobs-track, .practice-bar, .iv-grid';


  function gate(e) {
    if (state.replay) return;
    if (!GATE_ON) return;
    if (state.session && state.verified) return;
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest(OWN_UI)) return;
    /* A control that opens the account card itself says so with this attribute. The gate runs in the
       capture phase and stops immediate propagation, so without this exemption the React handler on
       a sign-in button never runs and its "signin" argument is discarded: every sign-in affordance
       landed on the Create account face. The attribute is explicit rather than a class, so a future
       control is not caught by accident. */
    if (target.closest('[data-auth-open]')) return;
    if (target.closest(BROWSING)) return;
    var hit = target.closest(INTERACTIVE);
    if (!hit) return;
    if (hit.disabled) return;
    /* the simulator plays signed out: on its own page the click is not intercepted */
    if (!GATE_SIM && onSimPage()) return;
    if (!gatedHere()) return;
    /* On the mock picker the page is readable first and only the control that starts a
       sitting is a door. The nav, the notes and the links out stay clickable: a page
       that asks at the right moment, not one that traps the visitor until they answer. */
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    state.pending = hit;
    /* Every control asks the same way, on the card's Create account face: pressing an answer option
       and pressing an interview "Test yourself" tab are the same wish to start practising, so one
       ask serves both. The click is held until the session probe answers, never decided before it:
       settled and signed in it is replayed at the control the person aimed at, settled and signed
       out they get the card. */
    whenSettled(function (settled) {
      /* A probe that has not answered in five seconds is a slow probe, not a signed-out visitor.
         The click is dropped rather than turned into an account card the person never asked for:
         a stray tap on a gallery arrow on a weak connection must not read as the site grabbing
         them. They can tap again, and once the probe has answered the card is the right answer. */
      if (!settled) { state.pending = null; return; }
      if (hasAccess()) { replayPending(); return; }
      openDialog('signup');
    });
  }

  document.addEventListener('click', gate, true);
  document.addEventListener('submit', gate, true);
  document.addEventListener('auxclick', gate, true);

  /* ------------------------------------------------------- free allowance */

  /* The counter has to be on screen before the tenth item, not after it, so the
     limit reads as a limit rather than a surprise. */
  var freeBadge = null;
  var freeSaid = '';

  function paintAllowance() {
    var slot = document.querySelector('[data-free-slot]');
    var show = !!slot && ANON_FREE_CAP && !state.session && routeName() === 'practice';
    if (!show) {
      if (freeBadge) { freeBadge.remove(); freeBadge = null; freeSaid = ''; }
      return;
    }
    var left = allowanceLeft();
    var spent = left === 0;
    /* The count lives in the question header row, as part of the question. It
       never floats over content. React leaves this empty slot alone. */
    if (freeBadge && freeBadge.parentNode !== slot) { freeBadge.remove(); freeBadge = null; freeSaid = ''; }
    if (!freeBadge) {
      freeBadge = h('button', { class: 'ng-free ng-root', type: 'button' });
      freeBadge.addEventListener('click', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        openDialog('signup');
      });
      slot.appendChild(freeBadge);
    }
    var said = spent ? 'Free items used - sign up' : left + ' of ' + FREE_ITEMS + ' free';
    var tone = spent ? 'amber' : 'teal';
    if (said !== freeSaid) {
      freeSaid = said;
      freeBadge.textContent = said;
      freeBadge.setAttribute('data-tone', tone);
      freeBadge.setAttribute('aria-label', spent ? 'Free items used. Create an account to keep your answers' : left + ' of ' + FREE_ITEMS + ' free items left');
    }
    if (spent) promptOnce();
  }

  /* At ten the offer appears once, by itself. Not on every later render. */
  function promptOnce() {
    if (state.session) return;
    try {
      if (sessionStorage.getItem('ng.free.prompted')) return;
      sessionStorage.setItem('ng.free.prompted', '1');
    } catch (e) { return; }
    openDialog('signup');
  }

  window.addEventListener('ng:progress', paintAllowance);
  window.addEventListener('storage', paintAllowance);
  window.addEventListener('hashchange', function () { setTimeout(paintAllowance, 80); });
  window.addEventListener('popstate', function () { setTimeout(paintAllowance, 80); });
  setInterval(paintAllowance, 1200);
  /* The question row is re-created as the app moves between screens; follow it. */
  try {
    var pending = 0;
    new MutationObserver(function () {
      if (pending) return;
      pending = requestAnimationFrame(function () { pending = 0; paintAllowance(); });
    }).observe(document.body, { childList: true, subtree: true });
  } catch (e) { /* the interval still repaints */ }

  /* ---------------------------------------------------------------- boot */

  /* Where a reset link comes back to: this page's own directory, so it is right on the
     Cloudflare host (root) and on the GitHub Pages host (/nursegulf/) with no address written
     into the code. */
  function returnTo() {
    return location.origin + location.pathname.replace(/[^/]*$/, '');
  }

  /* A reset link arrives with a one-time credential in the address. It is exchanged for a session
     and the person lands on "choose a new password"; the credential is then removed from the
     address bar so a refresh cannot try to spend it twice. */
  async function takeRecoveryLink() {
    if (!RECOVERY) return false;
    var q = new URLSearchParams(location.search);
    var hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    var ok = false;
    try {
      if (hash.get('type') === 'recovery' && hash.get('access_token')) {
        var set = await client.auth.setSession({
          access_token: hash.get('access_token'),
          refresh_token: hash.get('refresh_token') || ''
        });
        ok = !set.error;
      } else if (q.get('code')) {
        var ex = await client.auth.exchangeCodeForSession(q.get('code'));
        ok = !ex.error;
      }
    } catch (e) { ok = false; }
    if (!ok) return false;
    try { history.replaceState({}, '', location.pathname); } catch (e) { /* older browser */ }
    openDialog('newpass');
    return true;
  }

  buildUI();
  paintAllowance();

  client.auth.onAuthStateChange(function (event, session) {
    var wasSignedIn = !!state.session;
    state.session = session || null;
    /* The session is the phase, not the profile read that follows it: waiting for the profile is
       what left a signed-in reader looking signed out for seconds after every load. */
    state.verified = !!state.session;
    if (session) {
      state.email = session.user.email || state.email;
      if (!wasSignedIn) loadProfile().then(renderChip);
      else renderChip();
    } else {
      state.profile = null;
      renderChip();
      if (wasSignedIn) { progressReady = false; progressState = 'idle'; }
    }
    setPhase(state.verified ? 'in' : 'out');
    /* The badge is painted from the same state as the gate; without this repaint it could still
       read "Enter your code" while the gate believed nobody was signed in. */
    paintAllowance();
  });

  /* Hidden means paused, not queued: back in view, the minute starts again from now. */
  document.addEventListener('visibilitychange', function () {
    if (state.view !== 'code' || !state.email) return;
    if (document.visibilityState === 'hidden') { stopAuto(); return; }
    var rec = readSends(state.email);
    if (rec.auto < AUTO_MAX) { rec.lastAt = Date.now(); writeSends(rec); }
    startAuto();
  });

  takeRecoveryLink();
  client.auth.getSession().then(function (res) {
    var session = res && res.data && res.data.session;
    /* A signed-out visitor is the ordinary case, and Supabase answers the session probe
       with 401 when a stored token has expired. Say so in one marked line so a 401 in a
       console is identifiable as this rather than as a fault. */
    if (!session) {
      try { console.info('[ng-auth] no session (expected for a signed-out visitor; a 401 here is this call)'); } catch (e) {}
      setPhase('out');
      /* A refresh in the middle of the code step comes back to it, rather than to a site that
         has forgotten the person was signing up. */
      var waiting = pendingEmail();
      if (CONFIRM && waiting) { state.email = waiting; openDialog('code'); return; }
      if (deepLink()) openDialog('signup');
      return;
    }
    state.session = session;
    state.verified = true;
    state.email = session.user.email || '';
    setPhase('in');
    return loadProfile().then(function () {
      renderChip();
      /* The account's copy is read before anything draws a zero that only means "not read yet". */
      pullProgress().then(function (changed) { if (changed) announceStore(); });
      loadEntitlement();
      loadAccess();
    });
  });

  /* The site opens on its landing pages. A link that drops someone straight
     into a section is entering something, so the gate fires there. */
  /* A link straight into the mock exam is entering something that needs an
     account. Everything else on the site is open now. */
  function deepLink() {
    /* Nothing opens a dialog on arrival any more. The mock picker is read first and asks
       at Start; the practice allowance is gone. A dialog that opens before anyone asked
       for anything is the same defect as a wall in front of the product. */
    return false;
  }

  window.addEventListener('hashchange', function () {
    if (hasAccess()) return;
    if (deepLink()) openDialog('signup');
  });

  /* Small public surface, so a React layer can read the session and open the
     dialog without duplicating any of this logic. */
  window.NurseGulfAuth = {
    client: client,
    /* A signed-in account is a usable account: there is no code to wait for. */
    getSession: function () { return state.session && state.verified ? state.session : null; },
    getProfile: function () { return state.profile; },
    isVerified: function () { return state.verified; },
    getEntitlement: function () { return state.entitlement; },
    /* visitor | entitled | unknown, plus plan, expires_at and days_left. unknown is not 'out'. */
    getAccess: access,
    reloadAccess: loadAccess,
    hasAccess: hasAccess,
    /* 'unknown' until the stored session has been probed, then 'in' or 'out'. A page must not
       read 'unknown' as 'out': that is the state that used to draw the sign-up card in front of
       a signed-in reader. */
    phase: function () { return phase; },
    /* true once the account's saved answers have been read into this browser */
    progressReady: function () { return progressReady; },
    /* idle | loading | ready | failed. 'failed' matters: the account could not be read, so the
       screens keep this device's copy and must label it as this device's. */
    progressState: function () { return progressState; },
    /* Resolve once this device's answers are on the account. The practice card awaits it before
       asking for an item's key, because the key is refused until the answer is saved. */
    pushNow: pushNow,
    open: openDialog,
    signOut: function () { return doSignOut(); }
  };
})();
