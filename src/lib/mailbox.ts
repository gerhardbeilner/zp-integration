export type MailboxFilter = 'all' | 'received' | 'sent' | 'trash';
export type MailboxAction = 'read' | 'unread' | 'trash' | 'restore' | 'delete';
export function allowedMailboxAction(action: MailboxAction, trash: boolean) {
  return action === 'read' || action === 'unread' || (trash ? action === 'restore' || action === 'delete' : action === 'trash');
}
export function visibleMailboxMessages<T extends { deleted_at?: string | null }>(messages: T[], trash: boolean): T[] {
  return messages.filter(m => Boolean(m.deleted_at) === trash);
}
export interface MailboxThread {
  peer: string; name: string; subject: string | null; preview: string; last_at: string; last_direction: string;
  unread: number; kind: string | null; tenant_id: string | null; application_id: string | null; profile_id: string | null;
  contact: boolean; received: boolean; last_opened: boolean;
}
export interface MailboxPage { threads: MailboxThread[]; total: number; unreadTotal: number; folderCounts: Record<string, number> }
