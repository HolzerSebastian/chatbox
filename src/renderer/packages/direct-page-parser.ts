import { Readability } from '@mozilla/readability'
import { fetchWithProxy } from '@/utils/request'

/** Fetch only the requested site; parsing its HTML must not load embedded resources. */
export async function parsePageDirect(url: string, signal?: AbortSignal): Promise<{ title: string; text: string }> {
  const target = new URL(url)
  if (target.protocol !== 'http:' && target.protocol !== 'https:')
    throw new Error('Only HTTP and HTTPS pages are supported')
  const response = await fetchWithProxy(target, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  const html = await response.text()
  const template = document.createElement('template')
  template.innerHTML = html
  // Templates are inert. Strip resources before creating Readability's document.
  for (const element of Array.from(
    template.content.querySelectorAll(
      'script, style, link, iframe, frame, object, embed, base, meta, svg, math, img, video, audio, source'
    )
  ))
    element.remove()
  for (const element of Array.from(template.content.querySelectorAll('*'))) {
    for (const attribute of Array.from(element.attributes)) {
      if (/^(?:on|src|style$)/i.test(attribute.name)) element.removeAttribute(attribute.name)
    }
  }
  const parsed = new DOMParser().parseFromString(template.innerHTML, 'text/html')
  const title = parsed.title
  const fallbackText = parsed.body.textContent?.trim() || ''
  const article = new Readability(parsed).parse()
  return { title: article?.title || title, text: article?.textContent?.trim() || fallbackText }
}
