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
  var STORE_KEY = 'nursegulf-auth';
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
    view: 'signup',       /* signup | signin | code | recover | newpass | done */
    purpose: 'signup',    /* what the code is for: signup | recovery */
    email: '',
    name: '',
    busy: false,
    pending: null,        /* the element whose click opened the dialog */
    replay: false,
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
    if (raw.indexOf('email not confirmed') !== -1) return 'This email still needs its code. We can send a new one.';
    if (raw.indexOf('already registered') !== -1 || raw.indexOf('already been registered') !== -1) return 'That email already has an account. Sign in instead.';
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
      .select('full_name, phone, email, created_at')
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
      return state.profile;
    }
    state.profile = res.data;
    return state.profile;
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
    var node = h('div', { class: 'ng-field' + (opts.type === 'password' ? ' ng-field--pw' : '') }, [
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
    render();
    var first = ui.card.querySelector('input:not([type=hidden]), .ng-submit');
    if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }, 30);
  }

  function render() {
    ui.body.innerHTML = '';
    renderTabs();

    if (state.view === 'signup') {
      ui.title.textContent = 'Create your account';
      ui.sub.textContent = EMAIL_CODES
        ? 'Free, and it takes a minute. ' + BRAND + ' sends you a code to confirm your email.'
        : 'Free, and it takes a minute. No email confirmation needed.';
      ui.body.appendChild(signupForm());
    } else if (state.view === 'signin') {
      ui.title.textContent = 'Welcome back';
      ui.sub.textContent = 'Sign in with your email and password.';
      ui.body.appendChild(signinForm());
    } else if (state.view === 'code') {
      ui.title.textContent = state.purpose === 'recovery' ? 'Reset your password' : 'Check your email';
      ui.sub.textContent = 'We sent a ' + CODE_LEN + '-digit code to your email. Enter it to ' +
        (state.purpose === 'recovery' ? 'choose a new password.' : 'open your account.');
      ui.body.appendChild(codeForm());
    } else if (state.view === 'recover') {
      ui.title.textContent = 'Reset your password';
      ui.sub.textContent = 'Enter your email and we will send a ' + CODE_LEN + '-digit code.';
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

    var form = h('form', { novalidate: true, autocomplete: 'on' }, [name.node, email.node, phone.node, pw.node, consentWrap, error, btn]);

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
          await afterSignIn();
          return;
        }
        state.purpose = 'signup';
        startResendClock();
        setView('code');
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
    var error = formError();
    var btn = submitBtn('Sign in');

    var forgot = h('p', { class: 'ng-alt' }, [
      h('button', { class: 'ng-link', type: 'button', text: 'Forgot your password?', onclick: function () { setView('recover', { email: email.input.value.trim().toLowerCase() }); } })
    ]);

    var form = h('form', { novalidate: true }, [email.node, pw.node, error, btn]);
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
            state.purpose = 'signup';
            try { await client.auth.resend({ type: 'signup', email: mail }); } catch (ignored) {}
            startResendClock();
            setView('code');
            return;
          }
          error.textContent = mapError(res.error);
          error.hidden = false;
          return;
        }
        state.session = res.data.session;
        await afterSignIn();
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
    var email = field({ id: 'ng-email', name: 'email', label: 'Email', type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', value: state.email });
    var error = formError();
    var btn = submitBtn('Send code');
    var form = h('form', { novalidate: true }, [email.node, error, btn,
      altLine('Remembered it?', 'Sign in', function () { setView('signin'); })]);

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (state.busy) return;
      clearErrs({ email: email });
      var mail = email.input.value.trim().toLowerCase();
      if (!validEmail(mail)) { setErr(email, 'Enter a valid email address.'); return; }
      state.email = mail;
      btn.setBusy(true); state.busy = true;
      try {
        var res = await client.auth.resetPasswordForEmail(mail);
        if (res.error) { error.textContent = mapError(res.error); error.hidden = false; return; }
        state.purpose = 'recovery';
        startResendClock();
        setView('code');
      } catch (err) {
        error.textContent = mapError(err); error.hidden = false;
      } finally { btn.setBusy(false); state.busy = false; }
    });
    return form;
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
    var resend = h('button', { class: 'ng-link', type: 'button', text: 'Send a new code' });
    var resendLine = h('p', { class: 'ng-alt' }, [document.createTextNode('Did not get it? '), resend]);
    var sent = h('div', { class: 'ng-sent' }, [
      document.createTextNode('Sent to '),
      h('b', { text: state.email }),
      document.createTextNode('. It can take a minute; check spam too.')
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
        var res = await client.auth.verifyOtp({ email: state.email, token: token, type: state.purpose });
        if (res.error) {
          error.textContent = mapError(res.error);
          error.hidden = false;
          boxes.forEach(function (b) { b.disabled = false; });
          boxes[0].focus();
          return;
        }
        state.session = res.data.session;
        if (state.purpose === 'recovery') { setView('newpass'); return; }
        await afterSignIn();
      } catch (err) {
        error.textContent = mapError(err);
        error.hidden = false;
        boxes.forEach(function (b) { b.disabled = false; });
      } finally {
        state.busy = false; btn.setBusy(false); code.removeAttribute('data-busy');
      }
    }

    resend.addEventListener('click', async function () {
      var wait = Math.ceil((state.resendAt - Date.now()) / 1000);
      if (wait > 0) return;
      resend.disabled = true;
      try {
        var res = state.purpose === 'recovery'
          ? await client.auth.resetPasswordForEmail(state.email)
          : await client.auth.resend({ type: 'signup', email: state.email });
        if (res.error) { error.textContent = mapError(res.error); error.hidden = false; return; }
        startResendClock();
      } catch (err) {
        error.textContent = mapError(err); error.hidden = false;
      }
    });

    var form = h('form', { novalidate: true }, [sent, code, error, btn, resendLine]);
    form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });

    setTimeout(function () { boxes[0].focus(); }, 40);
    tickResend(resend);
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
      btn.textContent = 'Send a new code in ' + wait + 's';
      setTimeout(function () { if (btn.isConnected) tickResend(btn); }, 500);
    } else {
      btn.disabled = false;
      btn.textContent = 'Send a new code';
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

  function openDialog(view) {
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
    setTimeout(function () {
      if (!ui.overlay.getAttribute('data-open')) ui.overlay.hidden = true;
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
      chip.classList.remove('ng-user--float');
      if (chip.parentElement !== host) host.appendChild(chip);
      return true;
    }
    if (!chip.isConnected) {
      chip.classList.add('ng-user--float');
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
    var existing = document.querySelector('.ng-user');
    if (!state.session) {
      if (existing) existing.remove();
      if (chipWatch) { clearInterval(chipWatch); chipWatch = null; }
      return;
    }
    var name = displayName();
    var chip = existing || h('button', { class: 'ng-user', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    chip.innerHTML = '';
    chip.appendChild(h('span', { class: 'ng-avatar', text: initials(name) }));
    chip.appendChild(h('span', { class: 'ng-user-name', text: firstName(name) || 'Account' }));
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
        state.session = null; state.profile = null;
        renderChip();
        toast('Signed out');
      }
    }));
    ui.menu.hidden = false;
    var rect = chip.getBoundingClientRect();
    var w = 214;
    var left = Math.min(Math.max(8, rect.right - w), window.innerWidth - w - 8);
    var top = rect.bottom + 8;
    ui.menu.style.left = left + 'px';
    ui.menu.style.top = Math.min(top, window.innerHeight - 120) + 'px';
    chip.setAttribute('aria-expanded', 'true');
  }

  function closeMenu() {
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

  /* ------------------------------------------------------------ interaction gate */

  /* One switch for the whole account gate, and the only thing that decides it.
     false (today): no gate at all. A signed-out visitor can do everything the site does - navigate,
            switch track, practise, sit a mock, open and finish a case set, see the score and review.
            An account is optional and only adds saving progress beyond the device; progress for a
            signed-out visitor lives in this browser's local storage.
     true:  the original gate - every interactive element prompts for an account before it works.
     It waits on the custom domain and the email verification codes going live. Nothing else in the
     file branches on it, so turning the gate back on is this one value. */
  var GATE_EVERY_ACTION = false;

  var INTERACTIVE = 'button, a[href], input, select, textarea, label[for], summary, [role="button"], [role="tab"], [role="link"], [contenteditable="true"], [onclick]';
  var OWN_UI = '.ng-root, .ng-user, .ng-menu, .ng-toast';

  function gate(e) {
    if (state.session || state.replay) return;
    var target = e.target;
    if (!target || !target.closest) return;
    if (target.closest(OWN_UI)) return;
    var hit = target.closest(INTERACTIVE);
    if (!hit) return;
    if (hit.disabled) return;
    /* gate off: nothing is intercepted, every click reaches the page */
    if (!GATE_EVERY_ACTION) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    state.pending = hit;
    openDialog('signup');
  }

  document.addEventListener('click', gate, true);
  document.addEventListener('submit', gate, true);
  document.addEventListener('auxclick', gate, true);

  /* ---------------------------------------------------------------- boot */

  buildUI();

  client.auth.onAuthStateChange(function (event, session) {
    var wasSignedIn = !!state.session;
    state.session = session || null;
    if (session) {
      state.email = session.user.email || state.email;
      if (!wasSignedIn) loadProfile().then(renderChip);
      else renderChip();
    } else {
      state.profile = null;
      renderChip();
    }
  });

  client.auth.getSession().then(function (res) {
    var session = res && res.data && res.data.session;
    if (session) {
      state.session = session;
      state.email = session.user.email || '';
      loadProfile().then(renderChip);
    }
  });

  /* Small public surface, so a React layer can read the session and open the
     dialog without duplicating any of this logic. */
  window.NurseGulfAuth = {
    client: client,
    getSession: function () { return state.session; },
    getProfile: function () { return state.profile; },
    open: openDialog,
    signOut: function () { return client.auth.signOut(); }
  };
})();
