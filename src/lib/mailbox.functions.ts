import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { allowedMailboxAction, type MailboxPage } from '@/lib/mailbox';
async function requireAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.from('user_roles').select('role').eq('user_id',ctx.userId).eq('role','admin').maybeSingle();
  if (error || !data) throw new Error('Nicht autorisiert');
}
const peer = z.string().trim().toLowerCase().email().max(254).regex(/^[^,()\\"]+$/);
export const listPortalMailbox = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ filter: z.enum(['all','received','sent','trash']), q: z.string().max(120), offset: z.number().int().min(0), folder: z.string().uuid().nullable() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const { data: result, error } = await (context.supabase as any).rpc('portal_mail_threads',{ p_filter:data.filter,p_q:data.q,p_offset:data.offset,p_folder:data.folder });
    if (error) throw new Error('Postfach konnte nicht geladen werden. Bitte die Postfach-Migration auf dem Server prüfen.');
    return result as MailboxPage;
  });
export const changeMailboxThreads = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ peers:z.array(peer).min(1).max(50), action:z.enum(['read','unread','trash','restore','delete']), trash:z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    if (!allowedMailboxAction(data.action,data.trash)) throw new Error('Diese Aktion ist in diesem Ordner nicht erlaubt.');
    const { error } = await (context.supabase as any).rpc('portal_mail_action',{ p_peers:data.peers,p_action:data.action,p_trash:data.trash });
    if (error) throw new Error('Die Postfach-Aktion konnte nicht gespeichert werden.');
    return { ok:true };
  });
export const getPortalMailMessages = createServerFn({ method:'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ peer, trash:z.boolean(), offset:z.number().int().min(0).default(0) }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    let query = (context.supabase as any).from('lead_messages').select('*').or(`peer_email.eq.${data.peer},from_email.eq.${data.peer},to_email.eq.${data.peer}`);
    query = data.trash ? query.not('deleted_at','is',null) : query.is('deleted_at',null);
    const { data: rows,error } = await query.order('created_at',{ ascending:false }).order('id',{ ascending:false }).range(data.offset,data.offset+49);
    if (error) throw new Error('Nachrichten konnten nicht geladen werden.');
    return { messages: (rows ?? []).reverse() as any[], hasMore:rows?.length === 50 };
  });
