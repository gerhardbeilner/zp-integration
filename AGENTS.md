<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Imported portal architecture
- Keep TanStack Start and the target-pinned TanStack versions; the imported portal already uses this routing and server model.
- Retain the user-managed server and existing Supabase authentication; the owner explicitly rejected a data/account move to Lovable Cloud.
- Keep standalone server programs and historical SQL as deployment/reference material; do not launch jobs or apply external migrations automatically.
- Preserve the source compiler compatibility settings during import so stricter template-only flags do not alter the imported code contract.

## Security rules for public and privileged code
- Compare e-mail addresses literally: wrap values for `.ilike()`/`.or()` with `escapeLike`/`orIlikeExact` from src/lib/like-escape.ts, and log addresses only through `maskEmail`. Why: `%` and `_` are valid in addresses and once matched other applicants' records.
- Public routes never return credentials, login codes or SMS for a record the request did not create itself, and never write to records found only by a caller-supplied e-mail. Why: an address alone is not proof of ownership.
- Template placeholders for landing pages and the admin preview go through `fillPlaceholders` in src/lib/legal-content.ts (mirrored to landing-server/legal-content.js via scripts/build-legal-content-js.mjs); never substitute values with split/join. Why: values must be neutralised for the place they land in (text, attribute, script, stylesheet).
- Values from public forms inside mail templates of supabase/functions pass through _shared/template-escape.ts. Why: names once became markup, links and buttons in reminder mails.
