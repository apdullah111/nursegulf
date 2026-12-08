/* NurseGulf accounts
 * ------------------
 * Signup, email-code verification, sign-in, password recovery and the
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

  var CODE_LEN = CFG.codeLength || 6;
  var RESEND_S = CFG.resendSeconds || 45;
  var BRAND = CFG.brandName || 'NurseGulf';
  var SUPPORT = CFG.supportEmail || '';
  var STORE_KEY = 'nursegulf-auth';
  /* A person who signed up and is waiting for the hand-sent code loses the session the moment the
     access token expires and the refresh is rejected: Supabase drops it, and the gate then met them
     with a second signup form, which reads as "your account does not exist". The account does exist,
     so this browser keeps one fact about it - that a signup was started here, and the address it was
     started with - and the gate sends that visitor to the code step. No token, no password, nothing
     that could sign anyone in; the code itself is still checked on the server. */
  var WAIT_KEY = 'nursegulf-waiting';
  var WAIT_DAYS = 30;
  function readWaiting() {
    try {
      var w = JSON.parse(localStorage.getItem(WAIT_KEY) || 'null');
      if (!w || !w.at) return null;
      if (Date.now() - w.at > WAIT_DAYS * 86400000) { clearWaiting(); return null; }
      return w;
    } catch (e) { return null; }
  }
  function writeWaiting(email) {
    try { localStorage.setItem(WAIT_KEY, JSON.stringify({ email: email || '', at: Date.now() })); } catch (e) { /* storage blocked */ }
  }
  function clearWaiting() {
    try { localStorage.removeItem(WAIT_KEY); } catch (e) { /* storage blocked */ }
  }
  /* Both default to false: the project runs without an email step. See the
   * comments in config.js for how to switch emailed codes back on. */
  var EMAIL_CODES = CFG.emailCodesEnabled === true;
  var RECOVERY = CFG.passwordRecoveryEnabled === true;

  var client = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: {
      persistSession: true,        /* keeps the device signed in between visits */
      autoRefreshToken: true,      /* refreshes the session silently in the background */
      detectSessionInUrl: false,   /* codes are typed, never links */
      flowType: 'pkce',
      storageKey: STORE_KEY
    }
  });

  var state = {
    session: null,
    profile: null,
    verified: false,
    waitingLocal: false,  /* a signup was started on this device and the code has not been entered */
    entitlement: null,
    keyId: '',
    view: 'signup',       /* signup | signin | code | recover | newpass | done */
    purpose: 'signup',    /* what the code is for: signup | recovery */
    email: '',
    name: '',
    busy: false,
    pending: null,        /* the element whose click opened the dialog */
    replay: false,
    offer: false,         /* the dialog was opened by the free-items limit */
    resendAt: 0
  };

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

  function cleanPhone(raw) {
    var v = String(raw || '').replace(/[\s()\-.]/g, '');
    if (!v) return '';
    if (v.slice(0, 2) === '00') v = '+' + v.slice(2);
    if (v[0] !== '+') {
      if (/^0\d{9,10}$/.test(v)) v = '+20' + v.slice(1);      /* local Egyptian */
      else if (/^\d{8,15}$/.test(v)) v = '+' + v;
    }
    return v;
  }

  function validPhone(v) {
    return /^\+[1-9]\d{7,14}$/.test(v);
  }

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

  function mapError(err) {
    var raw = String((err && (err.message || err.error_description || err.msg)) || '').toLowerCase();
    if (!raw) return 'Something went wrong. Please try again.';
    if (raw.indexOf('invalid login credentials') !== -1) return 'That email and password do not match an account.';
    if (raw.indexOf('email not confirmed') !== -1) return 'This email still needs its code. Write to ' + SUPPORT + ' and we will send a new one.';
    if (raw.indexOf('already registered') !== -1 || raw.indexOf('already been registered') !== -1) return 'That email already has an account. If it is yours, write to ' + SUPPORT + ' and it will be restored.';
    if (raw.indexOf('token has expired') !== -1 || (raw.indexOf('invalid') !== -1 && raw.indexOf('token') !== -1)) return 'That code is not right or has expired. Check the newest email and try again.';
    if (raw.indexOf('for security purposes') !== -1) return 'Just a moment - please wait a few seconds before trying again.';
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

  async function loadProfile() {
    if (!state.session) { state.profile = null; return null; }
    var user = state.session.user;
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
      if (!repair.error) state.profile = repair.data;
      syncVerified();
      return state.profile;
    }
    state.profile = res.data;
    syncVerified();
    return state.profile;
  }

  function syncVerified() {
    state.verified = !!(state.profile && state.profile.verified_at);
    if (state.verified) {
      state.waitingLocal = false;
      clearWaiting();
    } else if (state.session) {
      state.waitingLocal = false;
      writeWaiting(state.email || (state.session.user && state.session.user.email));
    }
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

  function hasAccess() { return !!(state.session && state.verified); }

  /* The optional Key ID. It is kept until it is spent, so a value typed before
     the redeem module has loaded is still applied once it does. */
  function rememberKeyId(value) {
    var v = (value || '').trim().slice(0, 64);
    state.keyId = v;
    try { if (v) localStorage.setItem('ng.keyid', v); else localStorage.removeItem('ng.keyid'); } catch (e) {}
    return v;
  }

  function loadKeyId() {
    try { return (localStorage.getItem('ng.keyid') || '').trim(); } catch (e) { return ''; }
  }

  async function redeemNow() {
    var v = state.keyId || loadKeyId();
    if (!v || !hasAccess()) return false;
    var api = window.NurseGulfRedeem;
    /* The redeem side owns the server call. Until its module is on the page the
       value stays in storage and it picks it up itself. */
    if (!api || typeof api.redeem !== 'function') return false;
    try {
      var out = await api.redeem(v);
      /* The redeem side answers {ok:true, plan, granted_at} or {ok:false, reason, message}. */
      var ok = out === true || !!(out && out.ok === true);
      rememberKeyId('');
      if (ok) {
        toast('Activation code accepted');
        await loadEntitlement();
      } else {
        var why = out && out.message ? String(out.message) : '';
        toast(why || 'That activation code did not work');
      }
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  function handOverToRedeem() {
    var api = window.NurseGulfRedeem;
    if (api && typeof api.mount === 'function') {
      try { api.mount(); } catch (e) {}
    }
    if (loadKeyId()) redeemNow();
  }

  /* Both flows end here: a verified account goes straight in; a new one is told
     that a code is on its way and shown where to type it. */
  async function afterAuth(justSignedUp) {
    await loadProfile();
    if (state.verified) { await afterSignIn(); return; }
    /* Only a brand new account asks for a code here. Someone coming back to an
       account that is still waiting must not silently replace the code that is
       already on its way to them. */
    if (justSignedUp) { await requestCode(); }
    setView('code');
  }

  /* Asks the database for a code. The browser cannot read the code back: it is
     read by the administrator and sent by hand from the NurseGulf mailbox. */
  async function requestCode() {
    try {
      var res = await client.rpc('ng_request_code');
      if (res && res.error && window.console) console.warn('[NurseGulf] code request failed', res.error.message);
      return res;
    } catch (err) { return null; }
  }

  function codeError(out) {
    var reason = (out && out.reason) || '';
    if (reason === 'expired') return 'That code has expired. Write to ' + SUPPORT + ' and we will send a new one.';
    if (reason === 'too_many') return 'Too many tries on that code. Write to ' + SUPPORT + ' and we will send a new one.';
    if (reason === 'no_code') return 'No code is waiting for this account yet. Write to ' + SUPPORT + ' and we will send one.';
    if (reason === 'not_signed_in') return 'Your session ended. Sign in again to enter the code.';
    if (reason === 'wrong') {
      var left = typeof out.left === 'number' ? out.left : null;
      return 'That code does not match.' + (left ? ' ' + left + (left === 1 ? ' try' : ' tries') + ' left.' : '');
    }
    return 'That code did not work. Check the six digits and try again.';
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

  function keyIdField() {
    return field({
      id: 'ng-keyid', name: 'keyid', label: 'Activation code (optional)', type: 'text',
      autocomplete: 'off', placeholder: 'Paste your activation code',
      hint: "The activation code we send you by hand. Leave it empty if you don't have one yet."
    });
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
    render();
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
      ui.sub.textContent = state.offer
        ? 'That\'s all ten free items. An account keeps the answers you just gave, and your progress follows you to another device.'
        : 'Free, and it takes a minute. We send a ' + CODE_LEN +
          '-digit code by hand, so it can take a few hours; your account is saved meanwhile.';
      ui.body.appendChild(signupForm());
    } else if (state.view === 'signin') {
      ui.title.textContent = 'Welcome back';
      ui.sub.textContent = 'Sign in with your email and password.';
      ui.body.appendChild(signinForm());
    } else if (state.view === 'code') {
      ui.title.textContent = 'Your code comes by hand';
      ui.sub.textContent = 'Your account is saved. A person sends the ' + CODE_LEN + '-digit code to ' +
        (state.email || 'your email') + ', so it can take a few hours, and longer overnight. ' +
        'Enter it here when it arrives and you are in.';
      ui.body.appendChild(codeForm());
    } else if (state.view === 'recover') {
      ui.title.textContent = 'Reset your password';
      ui.sub.textContent = 'Write to ' + SUPPORT + ' from the address on the account and we will set a new password by hand. It can take a few hours.';
      ui.body.appendChild(recoverForm());
    } else if (state.view === 'newpass') {
      ui.title.textContent = 'Choose a new password';
      ui.sub.textContent = 'You are verified. Set the password you want to use from now on.';
      ui.body.appendChild(newPasswordForm());
    } else if (state.view === 'done') {
      ui.title.textContent = 'You are in';
      ui.sub.textContent = '';
      ui.body.appendChild(doneView());
    }
  }

  /* --------------------------------------------------------------- views */

  function signupForm() {
    var name = field({ id: 'ng-name', name: 'name', label: 'Full name', autocomplete: 'name', placeholder: 'Ahmed Hassan', value: state.name });
    var email = field({ id: 'ng-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', value: state.email });
    var phone = field({ id: 'ng-phone', name: 'phone', label: 'Phone number', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '+20 100 123 4567', hint: 'With country code. Used only for your account.' });
    var pw = field({ id: 'ng-password', name: 'password', label: 'Password', type: 'password', autocomplete: 'new-password', placeholder: 'At least 8 characters' });
    var strength = h('div', { class: 'ng-strength', 'data-score': '0', 'aria-hidden': 'true' }, [h('i'), h('i'), h('i'), h('i')]);
    pw.node.insertBefore(strength, pw.err);
    pw.input.addEventListener('input', function () {
      strength.setAttribute('data-score', String(passwordScore(pw.input.value)));
    });

    var keyid = keyIdField();
    var consent = h('input', { type: 'checkbox', id: 'ng-consent', name: 'consent' });
    var consentWrap = h('label', { class: 'ng-consent', for: 'ng-consent' }, [
      consent,
      h('span', {}, [
        document.createTextNode('I agree to the '),
        h('a', { href: './privacy.html', target: '_blank', rel: 'noopener', text: 'privacy note' }),
        document.createTextNode(': ' + BRAND + ' keeps my name, email and phone to run my account, and never sells or posts them.')
      ])
    ]);

    var error = formError();
    var btn = submitBtn('Create account');

    /* The consent line scrolls with the fields. Pinned with the button it sat on
       top of the last field on a phone and hid the field's own helper text. */
    var foot = h('div', { class: 'ng-foot' }, [error, btn]);
    var fields = h('div', { class: 'ng-fields' }, [name.node, email.node, phone.node, pw.node, keyid.node, consentWrap]);
    var form = h('form', { novalidate: true, autocomplete: 'on', class: 'ng-signup-form' }, [fields, foot]);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ name: name, email: email, phone: phone, pw: pw });
      error.hidden = true;

      var fullName = name.input.value.trim().replace(/\s+/g, ' ');
      var mail = email.input.value.trim().toLowerCase();
      var tel = cleanPhone(phone.input.value);
      var pass = pw.input.value;
      var bad = false;

      if (fullName.length < 2) { setErr(name, 'Please write your name as it should appear.'); bad = true; }
      if (!validEmail(mail)) { setErr(email, 'Enter a valid email address.'); bad = true; }
      if (!validPhone(tel)) { setErr(phone, 'Add your country code, for example +20 100 123 4567.'); bad = true; }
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
              phone: tel,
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
          rememberKeyId(keyid.input.value);
          await afterAuth(true);
          redeemNow();
          return;
        }
        /* No session means the project still asks Supabase to send its own
           confirmation mail, which this site does not use. Say so plainly
           rather than showing a code box that cannot be filled. */
        error.textContent = 'Your account was created, but the sign-in did not finish. Try signing in with your email and password.';
        error.hidden = false;
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
      } finally {
        btn.setBusy(false); state.busy = false;
      }
    });

    return form;
  }

  function signinForm() {
    var email = field({ id: 'ng-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', value: state.email });
    var pw = field({ id: 'ng-password', name: 'password', label: 'Password', type: 'password', autocomplete: 'current-password', placeholder: 'Your password' });
    var keyid = keyIdField();
    var error = formError();
    var btn = submitBtn('Sign in');

    var forgot = h('p', { class: 'ng-alt' }, [
      h('button', { class: 'ng-link', type: 'button', text: 'Forgot your password?', onclick: function () { setView('recover', { email: email.input.value.trim().toLowerCase() }); } })
    ]);

    var form = h('form', { novalidate: true }, [email.node, pw.node, keyid.node, error, btn]);
    if (RECOVERY) form.appendChild(forgot);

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
            error.textContent = 'This account is still waiting for its code. Write to ' + SUPPORT + ' and we will send it by hand.';
            error.hidden = false;
            return;
          }
          error.textContent = mapError(res.error);
          error.hidden = false;
          return;
        }
        state.session = res.data.session;
        rememberKeyId(keyid.input.value);
        await afterAuth(false);
        redeemNow();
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
    /* There is no mailer, so there is nothing this screen could send. It tells
       the truth and hands the person the address that a human answers. Kept
       behind passwordRecoveryEnabled, which stays false until a mailer exists. */
    var btn = h('button', {
      class: 'ng-submit', type: 'button', text: 'Email ' + SUPPORT,
      onclick: function () { window.location.href = 'mailto:' + SUPPORT + '?subject=Password%20reset'; }
    });
    return h('form', { novalidate: true }, [
      h('p', { class: 'ng-alt' }, [
        document.createTextNode('Nobody can reset it from this page yet.')
      ]),
      btn,
      altLine('Remembered it?', 'Sign in', function () { setView('signin'); })
    ]);
  }

  function codeForm() {
    var boxes = [];
    var code = h('div', { class: 'ng-code' });
    for (var i = 0; i < CODE_LEN; i++) {
      var box = h('input', {
        type: 'text', inputmode: 'numeric', autocomplete: i === 0 ? 'one-time-code' : 'off',
        maxlength: '1', 'aria-label': 'Digit ' + (i + 1) + ' of ' + CODE_LEN
      });
      boxes.push(box);
      code.appendChild(box);
    }
    var error = formError();
    var btn = submitBtn('Verify and continue');
    var waiting = h('p', { class: 'ng-alt' }, [
      document.createTextNode('Nothing to do until it arrives. Your account is saved, so you can close this page and come back on this device later; the code will still work. '),
      document.createTextNode('If nothing has come after a few hours, write to '),
      h('a', { href: 'mailto:' + SUPPORT, text: SUPPORT }),
      document.createTextNode(' and we will sort it out.')
    ]);
    var sent = h('div', { class: 'ng-sent' }, [
      document.createTextNode('Going to '),
      h('b', { text: state.email }),
      document.createTextNode('. It is sent by hand, so check back.')
    ]);

    function value() { return boxes.map(function (b) { return b.value; }).join(''); }

    boxes.forEach(function (box, idx) {
      box.addEventListener('input', function () {
        box.value = box.value.replace(/\D/g, '').slice(0, 1);
        if (box.value && idx < boxes.length - 1) boxes[idx + 1].focus();
        if (value().length === CODE_LEN) submit();
      });
      box.addEventListener('keydown', function (e) {
        if (e.key === 'Backspace' && !box.value && idx > 0) { boxes[idx - 1].focus(); boxes[idx - 1].value = ''; e.preventDefault(); }
        if (e.key === 'ArrowLeft' && idx > 0) boxes[idx - 1].focus();
        if (e.key === 'ArrowRight' && idx < boxes.length - 1) boxes[idx + 1].focus();
      });
      box.addEventListener('paste', function (e) {
        e.preventDefault();
        var text = (e.clipboardData || window.clipboardData).getData('text') || '';
        var digits = text.replace(/\D/g, '').slice(0, CODE_LEN).split('');
        digits.forEach(function (d, k) { if (boxes[k]) boxes[k].value = d; });
        var next = Math.min(digits.length, boxes.length - 1);
        boxes[next].focus();
        if (digits.length === CODE_LEN) submit();
      });
    });

    async function submit() {
      if (state.busy) return;
      var token = value();
      if (token.length !== CODE_LEN) { error.textContent = 'Enter all ' + CODE_LEN + ' digits.'; error.hidden = false; return; }
      error.hidden = true;
      state.busy = true; btn.setBusy(true); code.setAttribute('data-busy', 'true');
      boxes.forEach(function (b) { b.disabled = true; });
      try {
        var res = await client.rpc('ng_verify_code', { p_code: token });
        if (res.error) {
          error.textContent = 'That did not go through. Try again in a moment.';
          error.hidden = false;
          boxes.forEach(function (b) { b.disabled = false; });
          boxes[0].focus();
          return;
        }
        var out = res.data || {};
        if (!out.ok) {
          error.textContent = codeError(out);
          error.hidden = false;
          boxes.forEach(function (b) { b.disabled = false; b.value = ''; });
          boxes[0].focus();
          return;
        }
        await afterSignIn();
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
        boxes.forEach(function (b) { b.disabled = false; });
      } finally {
        state.busy = false; btn.setBusy(false); code.removeAttribute('data-busy');
      }
    }

    var form = h('form', { novalidate: true }, [sent, code, error, btn, waiting]);
    form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });

    setTimeout(function () { boxes[0].focus(); }, 40);
    return form;
  }

  function newPasswordForm() {
    var pw = field({ id: 'ng-password', name: 'password', label: 'New password', type: 'password', autocomplete: 'new-password', placeholder: 'At least 8 characters' });
    var pw2 = field({ id: 'ng-password2', name: 'password2', label: 'Repeat it', type: 'password', autocomplete: 'new-password', placeholder: 'Same again' });
    var error = formError();
    var btn = submitBtn('Save password');
    var form = h('form', { novalidate: true }, [pw.node, pw2.node, error, btn]);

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

  function tickResend(btn) {
    var wait = Math.ceil((state.resendAt - Date.now()) / 1000);
    if (wait > 0) {
      btn.disabled = true;
      btn.textContent = 'Ask again in ' + (wait >= 60 ? Math.ceil(wait / 60) + ' min' : wait + 's');
      setTimeout(function () { if (btn.isConnected) tickResend(btn); }, 500);
    } else {
      btn.disabled = false;
      btn.textContent = 'Ask for a new code';
    }
  }

  function startResendClock() {
    state.resendAt = Date.now() + RESEND_S * 1000;
  }

  /* -------------------------------------------------------------- session */

  async function afterSignIn() {
    await loadProfile();
    touchLastSeen();
    renderChip();
    state.view = 'done';
    render();
    toast('Signed in as ' + (firstName(displayName()) || state.email));
    /* Take this device's progress up to the account, and bring the account's
       progress down to this device. */
    pullProgress().then(function (changed) { if (changed) syncOnBoot(); });
    loadEntitlement().then(handOverToRedeem);
  }

  function finishDialog() {
    var pending = state.pending;
    state.pending = null;
    closeDialog();
    if (pending && pending.isConnected) {
      state.replay = true;
      try { pending.click(); } catch (e) { /* element went away */ }
      setTimeout(function () { state.replay = false; }, 60);
    }
  }

  function openDialog(view, opts) {
    /* Where the keyboard was before the dialog took over. Closing used to leave focus on <body>,
       so a keyboard user who opened Sign in had to tab in from the top of the page again. */
    state.lastFocus = document.activeElement;
    state.view = view || 'signup';
    state.offer = !!(opts && opts.offer);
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
    ui.menu.appendChild(h('div', { class: 'ng-menu-meta' }, [
      h('b', { text: displayName() || 'Your account' }),
      h('span', { text: state.email || (state.session && state.session.user.email) || '' })
    ]));
    ui.menu.appendChild(h('button', {
      type: 'button', role: 'menuitem', text: 'Sign out',
      onclick: async function () {
        closeMenu();
        await client.auth.signOut();
        state.session = null; state.profile = null; state.verified = false;
        state.waitingLocal = false; clearWaiting();
        renderChip();
        paintAllowance();
        toast('Signed out');
      }
    }));
    ui.menu.hidden = false;
    placeMenu(chip);
    /* The activation row is appended to this menu by ng-redeem after it is
       shown, so the panel grows after it has been placed: 111px at click time
       and 145px with the row. The extra 34px used to land on top of the chip
       the panel hangs from. Re-place it whenever its children change. */
    if (typeof MutationObserver === 'function') {
      if (ui.menuWatch) ui.menuWatch.disconnect();
      ui.menuWatch = new MutationObserver(function () {
        if (!ui.menu || ui.menu.hidden) return;
        placeMenu(ui.chip && ui.chip.isConnected ? ui.chip : chip);
      });
      ui.menuWatch.observe(ui.menu, { childList: true });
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
    var w = 214;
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
      answers[id] = cloud;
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

  async function pushProgress() {
    if (!state.session || !state.verified) return;
    var uid = state.session.user.id;
    var owner = readOwner();
    /* Another account's answers are never sent up, not even in the moment
       between signing in and the handover finishing. */
    if (owner && owner !== uid) return;
    var data = readLocalStore();
    if (!data) return;
    var res = await client.from('progress').upsert({
      user_id: uid,
      data: data,
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' });
    if (res.error) { if (window.console) console.warn('[NurseGulf] progress save failed', res.error.message); return; }
    writeOwner(uid);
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
    var res = await client.from('progress').select('data').eq('user_id', uid).maybeSingle();
    if (res.error) {
      if (window.console) console.warn('[NurseGulf] progress read failed', res.error.message);
      return false;
    }
    var cloud = res.data && res.data.data;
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
      return false;
    }
    var merged = mergeStore(local, cloud);
    var before = JSON.stringify(local || null);
    var after = JSON.stringify(merged);
    writeLocalStore(merged);
    writeOwner(uid);
    await pushProgress();
    return before !== after;
  }

  function queuePush() {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushProgress, 2500);
  }

  /* The app saves through localStorage.setItem, so one wrapper is enough to
     notice every answer and every finished mock. */
  (function watchStore() {
    try {
      var real = localStorage.setItem.bind(localStorage);
      localStorage.setItem = function (key, value) {
        real(key, value);
        if (key === PROGRESS_KEY && state.session && state.verified) queuePush();
      };
    } catch (e) { /* storage blocked */ }
  })();

  /* A merge only reaches the app after it reads the store again, so reload once
     per tab, and never in a loop. */
  async function syncOnBoot() {
    var changed = await pullProgress();
    if (!changed) return;
    var uid = state.session && state.session.user && state.session.user.id;
    try {
      if (sessionStorage.getItem('ng.synced.' + uid)) return;
      sessionStorage.setItem('ng.synced.' + uid, '1');
    } catch (e) { return; }
    location.reload();
  }

  /* ------------------------------------------------------------ interaction gate */

  /* Nothing on the site asks for an account. Every door - practice, the mock
     exam, the simulator, the CV check, the forms mirror - opens for a visitor who
     has not signed in, and no click is intercepted to put a sign-up in front of
     anyone. That is the owner's decision, taken plainly: open everything without
     creating an account.

     The account did not go away, it became optional. Sign-in stays in the header
     for anyone who wants progress saved across devices, the redeem and doctor
     codes still work, and the device-to-account merge still runs for people who
     sign in. The machinery below is kept intact and working: set GATE_ON back to
     true and the gate returns exactly as it was, which is one line rather than a
     rebuild. */
  var GATE_ON = false;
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

  var INTERACTIVE = 'button, a[href], input, select, textarea, label[for], summary, [role="button"], [role="tab"], [role="link"], [contenteditable="true"], [onclick], [tabindex]';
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
    raw = raw.replace(/\/+$/, '').toLowerCase();
    return raw.split('/')[0] || '';
  }

  /* The allowance is the answers this browser has recorded, which is exactly
     what an account would have kept for them. */
  function freeUsed() {
    var s = readLocalStore();
    return s && s.answers ? Object.keys(s.answers).length : 0;
  }

  function allowanceLeft() { return ANON_FREE_CAP ? Math.max(0, FREE_ITEMS - freeUsed()) : Infinity; }

  function gatedHere() {
    if (state.session && state.verified) return false;
    var r = routeName();
    if (r === 'mock') return true;
    if (r === 'practice') return ANON_FREE_CAP && allowanceLeft() === 0;
    return false;
  }


  function gate(e) {
    if (state.replay) return;
    if (!GATE_ON) return;
    if (state.session && state.verified) return;
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest(OWN_UI)) return;
    var hit = target.closest(INTERACTIVE);
    if (!hit) return;
    if (hit.disabled) return;
    /* the simulator plays signed out: on its own page the click is not intercepted */
    if (!GATE_SIM && onSimPage()) return;
    if (!gatedHere()) return;
    /* On the mock picker the page is readable first and only the control that starts a
       sitting is a door. The nav, the notes and the links out stay clickable: a page
       that asks at the right moment, not one that traps the visitor until they answer. */
    if (routeName() === 'mock' && !hit.closest('[data-gate]')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    state.pending = hit;
    if (state.session || state.waitingLocal) {
      /* Signed up, still waiting for the code: show the code step, not a
         second signup, and leave the code already on its way alone. */
      openDialog('code');
      return;
    }
    openDialog('signup', { offer: routeName() === 'practice' });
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
    /* Someone who has signed up and is waiting for the hand-sent code needs a
       way back into the code step, not only from a gated click. */
    var waiting = !!((state.session && !state.verified) || state.waitingLocal);
    var slot = document.querySelector('[data-free-slot]');
    var show = !!slot && (waiting || (ANON_FREE_CAP && !(state.session && state.verified) && routeName() === 'practice'));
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
        if ((state.session && !state.verified) || state.waitingLocal) { openDialog('code'); return; }
        openDialog('signup', { offer: allowanceLeft() === 0 });
      });
      slot.appendChild(freeBadge);
    }
    var said = waiting
      ? 'Enter your code'
      : spent
        ? 'Free items used - sign up'
        : left + ' of ' + FREE_ITEMS + ' free';
    var tone = spent || waiting ? 'amber' : 'teal';
    if (said !== freeSaid) {
      freeSaid = said;
      freeBadge.textContent = said;
      freeBadge.setAttribute('data-tone', tone);
      freeBadge.setAttribute('aria-label', waiting ? 'Enter your activation code' : spent ? 'Free items used. Create an account to keep your answers' : left + ' of ' + FREE_ITEMS + ' free items left');
    }
    if (spent && !waiting) promptOnce();
  }

  /* At ten the offer appears once, by itself. Not on every later render. */
  function promptOnce() {
    if (state.session) return;
    try {
      if (sessionStorage.getItem('ng.free.prompted')) return;
      sessionStorage.setItem('ng.free.prompted', '1');
    } catch (e) { return; }
    openDialog('signup', { offer: true });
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

  buildUI();
  paintAllowance();

  client.auth.onAuthStateChange(function (event, session) {
    var wasSignedIn = !!state.session;
    state.session = session || null;
    if (session) {
      state.email = session.user.email || state.email;
      if (!wasSignedIn) loadProfile().then(renderChip);
      else renderChip();
    } else {
      state.profile = null;
      /* Signed out by the server rather than by the person - an expired token it could not
         refresh - leaves the record in place, so the next gated click offers the code step.
         An explicit Sign out clears it in the menu handler. */
      var w = readWaiting();
      if (w) { state.waitingLocal = true; state.email = w.email || state.email; }
      renderChip();
    }
    /* The badge is painted from the same state as the gate; without this repaint it could still
       read "Enter your code" while the gate believed nobody was signed in. */
    paintAllowance();
  });

  client.auth.getSession().then(function (res) {
    var session = res && res.data && res.data.session;
    /* A signed-out visitor is the ordinary case, and Supabase answers the session probe
       with 401 when a stored token has expired. Say so in one marked line so a 401 in a
       console is identifiable as this rather than as a fault. */
    if (!session) {
      try { console.info('[ng-auth] no session (expected for a signed-out visitor; a 401 here is this call)'); } catch (e) {}
      /* A signup started here whose session the server has since dropped is still a person
         waiting for their code, not a stranger. */
      var w = readWaiting();
      if (w) { state.waitingLocal = true; state.email = w.email || state.email; paintAllowance(); }
    }
    if (session) {
      state.session = session;
      state.email = session.user.email || '';
      return loadProfile().then(function () {
        renderChip();
        if (state.verified) {
          syncOnBoot();
          loadEntitlement().then(handOverToRedeem);
        } else if (deepLink()) {
          /* came back on a link into the site while still waiting: the code
             step is where they need to be */
          openDialog('code');
        }
      });
    }
    if (deepLink()) openDialog(state.waitingLocal ? 'code' : 'signup');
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
    if (deepLink()) openDialog(state.session ? 'code' : 'signup');
  });

  /* Small public surface, so a React layer can read the session and open the
     dialog without duplicating any of this logic. */
  window.NurseGulfAuth = {
    client: client,
    /* Only a verified account counts as signed in, so the app keeps offering
       Sign in to someone who is still waiting for their code. */
    getSession: function () { return state.session && state.verified ? state.session : null; },
    getProfile: function () { return state.profile; },
    isVerified: function () { return state.verified; },
    getEntitlement: function () { return state.entitlement; },
    hasAccess: hasAccess,
    open: openDialog,
    signOut: function () { return client.auth.signOut(); }
  };
})();
