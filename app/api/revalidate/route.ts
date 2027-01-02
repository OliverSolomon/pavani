import { revalidatePath } from 'next/cache'
import { after, type NextRequest, NextResponse } from 'next/server'
import { parseBody } from 'next-sanity/webhook'
import { documentUrl, shareImage, type ShareKind } from '@/lib/seo'
import { submitToIndexNow } from '@/lib/indexnow'

const CARD_KIND: Record<string, ShareKind> = {
  property: 'property',
  post: 'insight',
  district: 'neighborhood',
}

interface WebhookBody {
  _type?: string
  _id?: string
  _updatedAt?: string
  slug?: { current?: string }
}

/**
 * Instant cache refresh for Studio edits.
 *
 * Point a Sanity webhook at https://<your-domain>/api/revalidate with the
 * same secret as SANITY_REVALIDATE_SECRET (sanity.io/manage → API →
 * Webhooks, trigger on create, update and delete, dataset "production").
 * Every publish then clears the whole site's cache, so the change shows on
 * the next page load. Without the webhook the site still refreshes on its own
 * within a minute (see sanity/lib/live.ts).
 *
 * The changed listing, article or neighbourhood is also pushed to IndexNow
 * (lib/indexnow.ts); a daily job re-sends anything a missed webhook skipped.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.SANITY_REVALIDATE_SECRET
  if (!secret) {
    return new Response('SANITY_REVALIDATE_SECRET is not set', { status: 500 })
  }

  try {
    const { isValidSignature, body } = await parseBody<WebhookBody>(
      req,
      secret,
      true // wait for the Content Lake to settle so the refetch sees the edit
    )

    if (!isValidSignature) {
      return new Response('Invalid signature', { status: 401 })
    }

    revalidatePath('/', 'layout')

    // Render the share card now, at the same versioned URL the page will
    // advertise, so the first WhatsApp preview of a new or edited listing,
    // article or neighbourhood comes straight from the CDN.
    const kind = body?._type ? CARD_KIND[body._type] : undefined
    const slug = body?.slug?.current
    if (kind && slug) {
      const card = shareImage(kind, slug, body._updatedAt)
      after(() =>
        fetch(card, { signal: AbortSignal.timeout(20_000) }).catch((err) =>
          console.warn('[revalidate] share card warm-up failed:', card, err)
        )
      )
    }

    // Tell Bing (and through it Copilot and ChatGPT search) and the other IndexNow engines the page changed, so a new
    // or edited listing is recrawled in minutes. Deletions are sent too: the engines then see the 404 and drop it.
    const page = body?._id?.startsWith('drafts.') ? null : documentUrl(body?._type, slug)
    if (page) {
      after(async () => {
        const sent = await submitToIndexNow([page])
        // Sent: an open "Indexing" to-do for this page is done.
        if (sent.ok && sent.submitted && body?._id && (body._type === 'property' || body._type === 'post')) {
          await (await import('@/lib/promote')).closeIndexingTodo(body._type, body._id).catch(() => undefined)
        }
        // The engines could not be told: the page becomes an "Indexing" to-do with quick actions instead of waiting
        // for the daily check (lib/promote.ts). Deduped while one is open.
        if (!sent.ok && slug && body?._id && (body._type === 'property' || body._type === 'post')) {
          const { raiseIndexingTodos } = await import('@/lib/promote')
          const title = await import('@/sanity/lib/client')
            .then(({ client }) => client.withConfig({ useCdn: false }).fetch<string | null>('*[_id == $id][0].title', { id: body._id }))
            .catch(() => null)
          await raiseIndexingTodos([{ type: body._type, id: body._id, title: title || slug, slug, url: page, updatedAt: body._updatedAt ?? null }]).catch((error) =>
            console.error('[revalidate] indexing to-do failed:', error)
          )
        }
      })
    }

    return NextResponse.json({
      revalidated: true,
      type: body?._type ?? null,
      id: body?._id ?? null,
      now: Date.now(),
    })
  } catch (err) {
    console.error('[revalidate] webhook failed:', err)
    return new Response('Webhook error', { status: 500 })
  }
}
