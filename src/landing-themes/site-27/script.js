(function(){'use strict';var button=document.querySelector('.it-menu');var nav=document.getElementById('it-mobile-nav');var desktop=document.querySelector('nav[aria-label="Hauptnavigation"]');if(!button||!nav||!desktop)return;desktop.querySelectorAll('a').forEach(function(a){var copy=a.cloneNode(true);copy.removeAttribute('class');nav.appendChild(copy);});function close(){nav.hidden=true;button.setAttribute('aria-expanded','false');}button.addEventListener('click',function(){nav.hidden=!nav.hidden;button.setAttribute('aria-expanded',String(!nav.hidden));});nav.addEventListener('click',close);document.addEventListener('keydown',function(e){if(e.key==='Escape'){close();button.focus();}});})();
/* Bewerbungsformular direkt auf der Seite (data-lv-apply, kein <form>). */
(function () {
  'use strict';
  var box = document.querySelector('[data-lv-apply]');
  if (!box) return;
  var button = box.querySelector('[data-lv-apply-send]');
  var status = box.querySelector('[data-lv-apply-status]');
  var thanks = box.parentNode.querySelector('[data-lv-apply-thanks]');
  if (!button || !status || !thanks) return;
  function say(text, state) { status.textContent = text; status.setAttribute('data-state', state); }
  function field(name) { return box.querySelector('[name="' + name + '"]'); }
  function value(name) { var f = field(name); return f ? String(f.value || '').trim() : ''; }
  function fail(text, name) { say(text, 'error'); var f = name && field(name); if (f) f.focus(); }

  // Ohne neue Zugangsdaten (z. B. bereits beworben): sagen, wie es weitergeht.
  function existingAccess() {
    var wrap = document.createElement('div'); wrap.className = 'it-form-existing';
    var note = document.createElement('p');
    note.textContent = 'Für diese Bewerbung wurden keine neuen Zugangsdaten erstellt. Falls Sie sich schon einmal beworben haben, melden Sie sich bitte mit Ihren bisherigen Zugangsdaten an oder setzen Sie Ihr Passwort im Portal zurück.';
    wrap.appendChild(note);
    var portal = String(window.PORTAL_URL || '').replace(/\/+$/, '');
    if (/^https:\/\//i.test(portal)) {
      var link = document.createElement('a'); link.href = portal + '/login';
      link.textContent = 'Zum Mitarbeiter-Portal'; wrap.appendChild(link);
    }
    thanks.appendChild(wrap);
  }

  function done(access) {
    box.hidden = true; thanks.hidden = false; thanks.textContent = '';
    if (access && access.email && access.password && typeof window.lvRenderPortalAccess === 'function') {
      thanks.classList.add('lv-access-host');
      thanks.parentNode.classList.add('lv-access-shell');
      window.lvRenderPortalAccess(access, thanks, { salutation: 'formal' });
    } else existingAccess();
    try { thanks.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {}
  }

  function send() {
    var first = value('first_name'), last = value('last_name'), mail = value('email'), phone = value('phone');
    if (!first) return fail('Bitte geben Sie Ihren Vornamen an.', 'first_name');
    if (!last) return fail('Bitte geben Sie Ihren Nachnamen an.', 'last_name');
    if (phone.replace(/\D/g, '').length < 7) return fail('Bitte geben Sie Ihre Handynummer an. Dorthin senden wir Ihre Zugangsdaten per SMS.', 'phone');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return fail('Bitte geben Sie eine gültige E-Mail-Adresse an.', 'email');
    var consent = field('consent');
    if (!consent || !consent.checked) return fail('Bitte stimmen Sie der Datenverarbeitung zu.', 'consent');
    var endpoint = String(window.PORTAL_API || '');
    if (!/^https?:\/\//i.test(endpoint)) return say('Das Formular ist gerade nicht erreichbar. Bitte kontaktieren Sie uns direkt – Ihre Daten wurden nicht übermittelt.', 'error');
    var data = {
      first_name: first, last_name: last, full_name: first + ' ' + last, email: mail, phone: phone,
      domain: location.hostname.replace(/^www\./, ''), flow_type: window.FLOW_TYPE || 'classic',
      dsgvo_consent: true, consent_timestamp: new Date().toISOString()
    };
    if (window.TENANT_ID) data.tenant_id = window.TENANT_ID;
    if (window.SOURCE_SLUG) data.source_slug = window.SOURCE_SLUG;
    if (window.PORTAL_URL) data.portal_url = window.PORTAL_URL;
    button.disabled = true; say('Wird gesendet …', 'busy');
    fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (response) {
        return response.json().catch(function () { return null; }).then(function (result) {
          if (response.status === 400) { var e = new Error('input'); e.input = true; throw e; }
          if (!response.ok || !result || result.success !== true) throw new Error('send');
          return result;
        });
      })
      .then(function (result) {
        try { if (typeof window.fbq === 'function') window.fbq('track', 'Lead'); } catch (_) {}
        done(result.portal_access);
      })
      .catch(function (error) {
        say(error && error.input
          ? 'Bitte prüfen Sie Ihre Angaben, vor allem Handynummer und E-Mail-Adresse.'
          : 'Ihre Bewerbung konnte nicht gesendet werden. Bitte versuchen Sie es erneut.', 'error');
      })
      .then(function () { button.disabled = false; });
  }

  button.addEventListener('click', send);
  box.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && event.target && event.target.tagName === 'INPUT' && event.target.type !== 'checkbox') {
      event.preventDefault(); send();
    }
  });
})();

