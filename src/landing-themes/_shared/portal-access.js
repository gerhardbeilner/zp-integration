/* One success card for imported company sites and the shared application form. */
(function () {
  'use strict';
  window.lvRenderPortalAccess = function (access, host, options) {
    if (!host || !access || !access.email || !access.password) return false;
    function el(tag, cls, text) {
      var node = document.createElement(tag); node.className = cls;
      if (text) node.textContent = text;
      return node;
    }
    var url = '';
    try {
      var parsed = new URL(access.login_url);
      if (parsed.protocol === 'https:') url = parsed.href;
    } catch (_) {}
    if (!url && /^https:\/\//i.test(String(window.PORTAL_URL || ''))) {
      url = String(window.PORTAL_URL).replace(/\/+$/, '') + '/login';
    }
    var formal = options && options.salutation === 'formal';
    function text(informal, polite) { return formal ? polite : informal; }
    var card = el('section', 'lv-access');
    card.setAttribute('aria-label', text('Dein Portalzugang', 'Ihr Portalzugang'));
    card.appendChild(el('div', 'lv-access-badge', '✓ Bewerbung erfolgreich eingegangen'));
    card.appendChild(el('h2', 'lv-access-title', text('Dein Portalzugang ist bereit', 'Ihr Portalzugang ist bereit')));
    card.appendChild(el('p', 'lv-access-intro', text('Danke für dein Interesse! Dein Konto ist eingerichtet. Melde dich jetzt an und erledige die nächsten Schritte für deine Bewerbung direkt im Portal.', 'Vielen Dank für Ihr Interesse! Ihr Konto ist eingerichtet. Melden Sie sich jetzt an und erledigen Sie die nächsten Schritte für Ihre Bewerbung direkt im Portal.')));
    var credentials = el('div', 'lv-access-credentials');
    credentials.appendChild(el('h3', 'lv-access-label', text('Deine Zugangsdaten', 'Ihre Zugangsdaten')));
    if (url) {
      var portal = el('a', 'lv-access-domain', new URL(url).hostname);
      portal.href = url; credentials.appendChild(portal);
    }
    [['E-Mail-Adresse', access.email], ['Temporäres Passwort', access.password]].forEach(function (entry) {
      var row = el('div', 'lv-access-row');
      var content = el('div', 'lv-access-value');
      content.appendChild(el('span', 'lv-access-label', entry[0]));
      content.appendChild(el('strong', entry[0] === 'Temporäres Passwort' ? 'lv-access-password' : '', String(entry[1])));
      row.appendChild(content);
      var copy = el('button', 'lv-access-copy', 'Kopieren'); copy.type = 'button';
      copy.setAttribute('aria-label', entry[0] + ' kopieren');
      copy.addEventListener('click', function () {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
          feedback.textContent = text('Bitte markiere die Zugangsdaten und kopiere sie manuell.', 'Bitte markieren Sie die Zugangsdaten und kopieren Sie sie manuell.'); return;
        }
        navigator.clipboard.writeText(String(entry[1])).then(function () {
          feedback.textContent = entry[0] + ' kopiert.';
        }, function () { feedback.textContent = text('Bitte markiere die Zugangsdaten und kopiere sie manuell.', 'Bitte markieren Sie die Zugangsdaten und kopieren Sie sie manuell.'); });
      });
      row.appendChild(copy); credentials.appendChild(row);
    });
    var feedback = el('p', 'lv-access-feedback'); feedback.setAttribute('role', 'status');
    credentials.appendChild(feedback); card.appendChild(credentials);
    if (url) {
      var cta = el('a', 'lv-access-cta', 'Jetzt einloggen & Bewerbung vervollständigen →');
      cta.href = url; card.appendChild(cta);
    }
    card.appendChild(el('p', 'lv-access-note', text('Speichere deine Zugangsdaten sicher und ändere dein Passwort nach dem ersten Login.', 'Speichern Sie Ihre Zugangsdaten sicher und ändern Sie Ihr Passwort nach dem ersten Login.')));
    card.appendChild(el('h3', 'lv-access-subtitle', 'So geht es jetzt weiter'));
    var steps = el('ol', 'lv-access-steps');
    [
      ['Im Portal anmelden', text('Nutze die Zugangsdaten oben. Ein weiteres Konto musst du nicht erstellen.', 'Nutzen Sie die Zugangsdaten oben. Ein weiteres Konto müssen Sie nicht erstellen.')],
      ['Profil vervollständigen', text('Ergänze deine Angaben und wähle deine gewünschte Vertragsart aus.', 'Ergänzen Sie Ihre Angaben und wählen Sie Ihre gewünschte Vertragsart aus.')],
      ['Vertrag & nächste Schritte', text('Prüfe den im Portal bereitgestellten Vertrag und unterschreibe ihn digital. Nach der Freischaltung geht es mit deiner Einarbeitung weiter.', 'Prüfen Sie den im Portal bereitgestellten Vertrag und unterschreiben Sie ihn digital. Nach der Freischaltung geht es mit Ihrer Einarbeitung weiter.')]
    ].forEach(function (step, i) {
      var item = el('li', 'lv-access-step');
      var number = el('span', 'lv-access-number', String(i + 1)); number.setAttribute('aria-hidden', 'true'); item.appendChild(number);
      var body = el('div', ''); body.appendChild(el('h4', '', step[0])); body.appendChild(el('p', '', step[1])); item.appendChild(body); steps.appendChild(item);
    });
    card.appendChild(steps);
    card.appendChild(el('p', 'lv-access-footer', text('Deine Bewerbung ist gespeichert. Mit dem Login machst du jetzt den nächsten Schritt.', 'Ihre Bewerbung ist gespeichert. Mit dem Login machen Sie jetzt den nächsten Schritt.')));
    var old = host.querySelector('.lv-access'); if (old) old.remove();
    host.appendChild(card);
    card.tabIndex = -1;
    try { card.focus({ preventScroll: true }); card.scrollIntoView({ behavior: 'auto', block: 'start' }); } catch (_) {}
    return true;
  };
})();
