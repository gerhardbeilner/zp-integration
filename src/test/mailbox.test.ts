import { describe, it, expect } from 'vitest';
import { allowedMailboxAction, visibleMailboxMessages } from '@/lib/mailbox';
describe('Postfach-Regeln', () => {
  it('Löschen aktiver Nachrichten verschiebt nur in den Papierkorb', () => {
    expect(allowedMailboxAction('trash',false)).toBe(true);
    expect(allowedMailboxAction('delete',false)).toBe(false);
  });
  it('Nur Papierkorb-Nachrichten werden wiederhergestellt oder endgültig gelöscht', () => {
    expect(allowedMailboxAction('restore',true)).toBe(true);
    expect(allowedMailboxAction('delete',true)).toBe(true);
    expect(allowedMailboxAction('trash',true)).toBe(false);
    expect(allowedMailboxAction('restore',false)).toBe(false);
  });
  it('Neue aktive Nachrichten bleiben beim Öffnen des Papierkorbs ausgeschlossen', () => {
    const rows=[{id:'old',deleted_at:'2026-12-15T00:00:00Z'},{id:'new',deleted_at:null}];
    expect(visibleMailboxMessages(rows,true).map(m=>m.id)).toEqual(['old']);
    expect(visibleMailboxMessages(rows,false).map(m=>m.id)).toEqual(['new']);
  });
});
