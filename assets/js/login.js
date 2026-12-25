/* BMSCE Pulse: sign up, sign in, and reset a forgotten password with a security question */
(function () {
  'use strict';
  var S = window.PulseStore, U = window.PulseUI;
  U.applyTheme(S.state.prefs.theme);

  var upForm = document.querySelector('[data-signup]'), inForm = document.querySelector('[data-signin]'), resetForm = document.querySelector('[data-reset]');
  var tabs = document.querySelectorAll('.auth-seg [role="tab"]'), seg = document.querySelector('.auth-seg');
  var USN_RE = /^[1-4][A-Z]{2}\d{2}[A-Z]{2}\d{3}$/;
  var OFFLINE = 'Can’t reach the Pulse server. Check your connection and try again.';

  // a request that hangs must not leave a button stuck on "Looking it up…": give up after 15 s
  function api(method, url, body) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, 15000);
    return fetch(url, { method: method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(timer); return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); },
        function (e) { clearTimeout(timer); throw e; });
  }

  function show(which) {
    tabs.forEach(function (t) { t.setAttribute('aria-selected', t.id === 'tab-' + which ? 'true' : 'false'); });
    upForm.hidden = which !== 'up'; inForm.hidden = which !== 'in'; resetForm.hidden = which !== 'reset';
    seg.hidden = which === 'reset';
    history.replaceState(null, '', which === 'in' ? '#signin' : which === 'reset' ? '#reset' : '#signup');
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.id === 'tab-in' ? 'in' : 'up'); }); });
  if (location.hash === '#signin') show('in');
  if (location.hash === '#reset') show('reset');

  api('GET', '/api/config').then(function (c) { if (c.google) document.querySelector('[data-google]').hidden = false; }, function () {});
  // where a signed-in person belongs: teachers to their portal, students to their dashboard (or its setup)
  function home(u) { return u && u.teacher ? 'teacher.html' : S.state.profile.complete ? 'app.html' : 'app.html#/setup'; }
  // already signed in? go straight there
  S.connect().then(function (u) { if (u) location.replace(home(u)); });

  /* Show / hide password: the button flips the field between hidden and plain text */
  document.querySelectorAll('.pw-toggle').forEach(function (b) {
    var input = b.parentNode.querySelector('input');
    b.addEventListener('click', function () {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.setAttribute('aria-pressed', String(show));
      b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
    // hide it again before the form is sent, so browsers save it as a password
    if (input.form) input.form.addEventListener('submit', function () {
      input.type = 'password'; b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Show password');
    }, true);
  });

  function fieldError(form, name, msg) {
    var input = form.elements[name], err = form.querySelector('[data-err="' + name + '"]');
    if (input) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (err) {
      err.hidden = !msg; err.textContent = msg || '';
      if (!err.id) err.id = 'err-' + name;
      if (input && msg) input.setAttribute('aria-describedby', err.id);
    }
  }

  /* Sign up ------------------------------------------------------------ */
  var qSel = upForm.elements.recoveryQuestion, customWrap = upForm.querySelector('[data-custom-q]');
  qSel.addEventListener('change', function () { customWrap.hidden = qSel.value !== 'custom'; if (qSel.value === 'custom') upForm.elements.recoveryCustom.focus(); });

  function validateSignup() {
    var f = upForm, first = null;
    var name = f.elements.name.value.trim(), usn = f.elements.usn.value.trim().toUpperCase(), pw = f.elements.password.value;
    var q = qSel.value, custom = f.elements.recoveryCustom.value.trim(), ans = f.elements.recoveryAnswer.value.trim();
    f.elements.usn.value = usn;
    var recErr = !q ? 'Pick a security question.' : q === 'custom' && custom.length < 8 ? 'Write your own question, at least 8 characters.' : ans.replace(/[^\p{L}\p{N}]/gu, '').length < 3 ? 'Your answer needs at least 3 letters or numbers.' : null;
    [['name', !name && 'Enter the name you want Pulse to use.', f.elements.name],
     ['usn', !USN_RE.test(usn) && 'Enter your USN exactly as it’s printed on your ID card.', f.elements.usn],
     ['password', (pw.length < 8 || pw.length > 128) && 'Use 8 to 128 characters.', f.elements.password],
     ['recovery', recErr, !q ? qSel : q === 'custom' && custom.length < 8 ? f.elements.recoveryCustom : f.elements.recoveryAnswer]].forEach(function (x) {
      fieldError(f, x[0], x[1] || null);
      if (x[1] && !first) first = x[2];
    });
    if (first) first.focus();
    return !first;
  }
  var busy = false;
  function create() {
    if (busy || !validateSignup()) return;
    busy = true;
    var f = upForm, err = f.querySelector('[data-form-err]');
    var profile = { name: f.elements.name.value.trim(), usn: f.elements.usn.value.trim().toUpperCase(), complete: false };
    err.hidden = true;
    var btn = f.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = 'Creating your account…';
    S.signup({
      name: profile.name, usn: profile.usn, password: f.elements.password.value, state: S.empty(profile),
      recoveryQuestion: qSel.value, recoveryCustom: f.elements.recoveryCustom.value.trim(), recoveryAnswer: f.elements.recoveryAnswer.value
    }).then(function (r) {
      busy = false; btn.disabled = false; btn.textContent = 'Create account';
      if (r.status === 201) { document.body.classList.add('is-leaving'); setTimeout(function () { location.href = 'app.html#/setup'; }, 450); return; }
      if (r.fields) { Object.keys(r.fields).forEach(function (k) { fieldError(f, k, r.fields[k]); }); return; }
      err.hidden = false; err.textContent = r.error || 'Couldn’t create the account. Try again.';
    }, function () {
      busy = false; btn.disabled = false; btn.textContent = 'Create account';
      err.hidden = false; err.textContent = OFFLINE;
    });
  }
  upForm.addEventListener('submit', function (e) { e.preventDefault(); create(); });
  document.addEventListener('complete', function (e) { if (e.target.matches('[data-create-hold]')) create(); });

  /* Sign in ------------------------------------------------------------ */
  inForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = inForm.querySelector('[data-in-err]'), btn = inForm.querySelector('button[type="submit"]');
    var usn = inForm.elements.usn.value.trim().toUpperCase(), pw = inForm.elements.password.value;
    if (!usn || !pw) { err.hidden = false; err.textContent = 'Enter your USN and password.'; (usn ? inForm.elements.password : inForm.elements.usn).focus(); return; }
    btn.disabled = true; btn.textContent = 'Signing in…'; err.hidden = true;
    S.login(usn, pw).then(function (r) {
      btn.disabled = false; btn.textContent = 'Sign in';
      if (r.status === 200) { location.href = home(r.user); return; }
      err.hidden = false; err.textContent = r.error || 'Couldn’t sign in. Try again.';
    }, function () {
      btn.disabled = false; btn.textContent = 'Sign in';
      err.hidden = false; err.textContent = OFFLINE;
    });
  });
  document.querySelector('[data-forgot]').addEventListener('click', function () {
    resetForm.elements.usn.value = inForm.elements.usn.value.trim().toUpperCase();
    show('reset'); resetForm.elements.usn.focus();
  });

  /* Reset with the security question ------------------------------------ */
  var step2 = resetForm.querySelector('[data-reset-step2]'), rErr = resetForm.querySelector('[data-reset-err]'), rBtn = resetForm.querySelector('[data-reset-btn]');
  var asked = null;
  function resetError(msg, field) {
    rErr.hidden = !msg; rErr.textContent = msg || '';
    ['usn', 'answer', 'password'].forEach(function (k) { resetForm.elements[k].removeAttribute('aria-invalid'); });
    if (field) { resetForm.elements[field].setAttribute('aria-invalid', 'true'); resetForm.elements[field].focus(); }
  }
  resetForm.elements.usn.addEventListener('input', function () {
    if (asked && resetForm.elements.usn.value.trim().toUpperCase() !== asked) { asked = null; step2.hidden = true; rBtn.textContent = 'Show my question'; }
  });
  document.querySelector('[data-back-signin]').addEventListener('click', function () { show('in'); inForm.elements.usn.focus(); });
  resetForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var usn = resetForm.elements.usn.value.trim().toUpperCase();
    resetForm.elements.usn.value = usn;
    if (!USN_RE.test(usn)) return resetError('Enter your USN exactly as it’s printed on your ID card.', 'usn');
    rBtn.disabled = true; resetError(null);
    if (!asked) {
      rBtn.textContent = 'Looking it up…';
      api('POST', '/api/recovery/question', { usn: usn }).then(function (r) {
        rBtn.disabled = false; rBtn.textContent = 'Show my question';
        if (r.status !== 200) return resetError(r.error || 'Couldn’t find that account.', 'usn');
        asked = usn;
        resetForm.querySelector('[data-question]').textContent = r.question;
        step2.hidden = false; rBtn.textContent = 'Reset password';
        resetForm.elements.answer.focus();
      }, function () { rBtn.disabled = false; rBtn.textContent = 'Show my question'; resetError(OFFLINE); });
      return;
    }
    var ans = resetForm.elements.answer.value, pw = resetForm.elements.password.value;
    if (!ans.trim()) { rBtn.disabled = false; return resetError('Type your answer.', 'answer'); }
    if (pw.length < 8 || pw.length > 128) { rBtn.disabled = false; return resetError('Use 8 to 128 characters for the new password.', 'password'); }
    rBtn.textContent = 'Resetting…';
    api('POST', '/api/recovery/reset', { usn: usn, answer: ans, password: pw }).then(function (r) {
      rBtn.disabled = false; rBtn.textContent = 'Reset password';
      if (r.status === 200) {
        U.toast('Password changed. Every other device is signed out.');
        S.connect().then(function (u) { setTimeout(function () { location.href = home(u || r.user); }, 600); });
        return;
      }
      resetError(r.error || 'Couldn’t reset the password. Try again.', r.field);
    }, function () { rBtn.disabled = false; rBtn.textContent = 'Reset password'; resetError(OFFLINE); });
  });

  U.enhance();
})();
