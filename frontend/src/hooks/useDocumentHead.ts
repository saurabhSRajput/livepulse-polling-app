import { useEffect } from 'react'

interface DocumentHeadOptions {
  title: string
  description: string
  canonicalPath?: string
  ogImage?: string
  noIndex?: boolean
}

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function setCanonical(url: string) {
  let el = document.querySelector('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  el.setAttribute('href', url)
}

export function useDocumentHead({
  title,
  description,
  canonicalPath,
  ogImage = '/og-image.png',
  noIndex = false,
}: DocumentHeadOptions) {
  useEffect(() => {
    const fullTitle = title.includes('LivePulse') ? title : `${title} | LivePulse`
    document.title = fullTitle

    const origin = window.location.origin
    const canonicalUrl = `${origin}${canonicalPath ?? window.location.pathname}`
    const imageUrl = ogImage.startsWith('http') ? ogImage : `${origin}${ogImage}`

    setMeta('name', 'description', description)
    setMeta('name', 'robots', noIndex ? 'noindex, nofollow' : 'index, follow')
    setCanonical(canonicalUrl)

    setMeta('property', 'og:title', fullTitle)
    setMeta('property', 'og:description', description)
    setMeta('property', 'og:url', canonicalUrl)
    setMeta('property', 'og:image', imageUrl)

    setMeta('name', 'twitter:title', fullTitle)
    setMeta('name', 'twitter:description', description)
    setMeta('name', 'twitter:image', imageUrl)
  }, [title, description, canonicalPath, ogImage, noIndex])
}
