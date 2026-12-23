(function () {
  'use strict';
  var burger = document.querySelector('header button[aria-label="Menü öffnen"]');
  var header = document.querySelector('header');
  if (burger && header) {
    var panel = document.createElement('nav');
    panel.className = 'tax-mobile-nav';
    panel.id = 'mobile-nav';
    panel.setAttribute('aria-label', 'Mobile Navigation');
    var desktop = header.querySelector('nav');
    if (desktop) desktop.querySelectorAll('a').forEach(function (link) {
      var copy = link.cloneNode(true); copy.removeAttribute('class'); panel.appendChild(copy);
    });
    header.appendChild(panel);
    burger.addEventListener('click', function () {
      burger.setAttribute('aria-expanded', String(panel.classList.toggle('is-open')));
    });
  }
  var email = document.querySelector('[data-tax-email]');
  if (email && !email.textContent.trim()) email.hidden = true;
  var position = document.querySelector('select[name="position"]');
  var selected = new URLSearchParams(location.search).get('stelle');
  if (position && selected && Array.from(position.options).some(function (option) { return option.value === selected; })) position.value = selected;

  // Ohne neue Zugangsdaten (z. B. bereits beworben): sagen, wie es weitergeht, statt nur „Danke“.
  function existingAccess(host) {
    var box = document.createElement('div'); box.className = 'rounded-card bg-card p-8';
    var note = document.createElement('p');
    note.textContent = 'Für diese Bewerbung wurden keine neuen Zugangsdaten erstellt. Falls du dich schon einmal beworben hast, melde dich bitte mit deinen bisherigen Zugangsdaten an oder setze dein Passwort im Portal zurück.';
    box.appendChild(note);
    var portal = String(window.PORTAL_URL || '').replace(/\/+$/, '');
    if (/^https:\/\//i.test(portal)) {
      var link = document.createElement('a'); link.href = portal + '/login';
      link.textContent = 'Zum Mitarbeiter-Portal'; box.appendChild(link);
    }
    host.appendChild(box);
  }

  function portalAccess(access, host) {
    if (!host) return;
    if (!access || !access.email || !access.password) return existingAccess(host);
    host.textContent = '';
    host.classList.add('lv-access-host');
    host.parentNode.classList.add('lv-access-shell');
    window.lvRenderPortalAccess(access, host);
  }

  document.querySelectorAll('[data-lv-apply], [data-lv-contact]').forEach(function (box) {
    var application = box.hasAttribute('data-lv-apply');
    var button = box.querySelector(application ? '[data-lv-apply-send]' : '[data-lv-contact-send]');
    var status = box.querySelector('[role="status"]');
    if (!button || !status) return;
    function say(text, state) { status.textContent = text; status.setAttribute('data-state', state); }
    function value(name) { var field = box.querySelector('[name="' + name + '"]'); return field ? String(field.value || '').trim() : ''; }
    button.addEventListener('click', function () {
      var consent = box.querySelector('[name="consent"]');
      if (!consent || !consent.checked) return say('Bitte stimme der Datenverarbeitung zu.', 'error');
      var invalid = Array.from(box.querySelectorAll('input, select, textarea')).find(function (field) { return !field.checkValidity(); });
      if (invalid) { say('Bitte fülle alle Pflichtfelder korrekt aus.', 'error'); invalid.reportValidity(); return; }
      var name = value('name'), mail = value('email');
      if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return say('Bitte gib deinen Namen und eine gültige E-Mail an.', 'error');
      var endpoint = String(window.PORTAL_API || '');
      if (!/^https?:\/\//i.test(endpoint)) return say('Senden ist gerade nicht möglich. Bitte kontaktiere uns direkt.', 'error');
      var data = { email: mail, domain: location.hostname.replace(/^www\./, '') };
      if (window.TENANT_ID) data.tenant_id = window.TENANT_ID;
      if (application) {
        if (value('phone').replace(/\D/g, '').length < 7) return say('Bitte gib deine Handynummer an. Dorthin senden wir deine Zugangsdaten per SMS.', 'error');
        data.full_name = name; data.phone = value('phone');
        data.message = value('position') ? 'Stelle: ' + value('position') : null;
        data.dsgvo_consent = true; data.consent_timestamp = new Date().toISOString();
        data.flow_type = window.FLOW_TYPE || 'classic';
        if (window.SOURCE_SLUG) data.source_slug = window.SOURCE_SLUG;
        if (window.PORTAL_URL) data.portal_url = window.PORTAL_URL;
      } else {
        data.name = name; data.message = value('message');
        if (!data.message) return say('Bitte schreibe eine Nachricht.', 'error');
        endpoint = new URL(endpoint).origin + '/api/public/contact';
      }
      button.disabled = true; say('Wird gesendet …', 'busy');
      fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (response) { if (!response.ok) throw new Error('send'); return response.json(); })
        .then(function (result) {
          if (application && result.success !== true) throw new Error('send');
          if (application) {
            try { if (typeof window.fbq === 'function') window.fbq('track', 'Lead'); } catch (_) {}
            var thanks = box.parentNode.querySelector('[data-lv-apply-thanks]');
            box.hidden = true; box.style.display = 'none';
            if (thanks) { thanks.hidden = false; portalAccess(result.portal_access, thanks); }
          } else {
            box.querySelectorAll('input, textarea').forEach(function (field) { if (field.type === 'checkbox') field.checked = false; else field.value = ''; });
            say('Vielen Dank! Deine Nachricht ist bei uns angekommen.', 'ok');
          }
        })
        .catch(function () { say('Senden fehlgeschlagen. Bitte versuche es erneut.', 'error'); })
        .then(function () { button.disabled = false; });
    });
  });
})();