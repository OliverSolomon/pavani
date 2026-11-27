import { revalidatePath } from 'next/cache'
import { after, type NextRequest, NextResponse } from 'next/server'
import { parseBody } from 'next-sanity/webhook'
import { shareImage, type ShareKind } from '@/lib/seo'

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
