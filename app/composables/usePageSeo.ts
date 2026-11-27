// <title>, meta description, canonical URL and Open Graph / Twitter tags for
// a page, server-rendered. Pass a getter so the tags follow the page's data:
//   usePageSeo(() => ({ title: article.value.title, path: articlePath(article.value), ... }))
//
// Absolute URLs are built from NUXT_PUBLIC_SITE_URL (useSiteUrl), never from
// the request's Host header.
export interface PageSeo {
  title: string
  description?: string
  // Path of the canonical URL, e.g. "/articles/8-hoc-rails" or "/articles?page=2".
  path: string
  // A relative image URL (e.g. a cover image variant) or an absolute one.
  image?: string | null
  imageAlt?: string
  type?: 'website' | 'article' | 'profile'
  // Pages that must not appear in search results (errors, private content).
  noindex?: boolean
  article?: { publishedTime: string; modifiedTime: string; author: string }
}

const SITE_NAME = 'DevBlog'

export function usePageSeo(input: () => PageSeo) {
  const siteUrl = useSiteUrl()
  const absolute = (url: string) => (/^https?:\/\//.test(url) ? url : `${siteUrl}${url}`)

  const seo = computed(input)
  const url = computed(() => absolute(seo.value.path))
  const image = computed(() => (seo.value.image ? absolute(seo.value.image) : undefined))

  useSeoMeta({
    title: () => seo.value.title,
    description: () => seo.value.description,
    robots: () => (seo.value.noindex ? 'noindex, follow' : undefined),
    ogSiteName: SITE_NAME,
    ogType: () => seo.value.type ?? 'website',
    ogTitle: () => seo.value.title,
    ogDescription: () => seo.value.description,
    ogUrl: () => url.value,
    ogImage: () => image.value,
    ogImageAlt: () => (image.value ? (seo.value.imageAlt ?? seo.value.title) : undefined),
    twitterCard: () => (image.value ? 'summary_large_image' : 'summary'),
    twitterTitle: () => seo.value.title,
    twitterDescription: () => seo.value.description,
    twitterImage: () => image.value,
    articlePublishedTime: () => seo.value.article?.publishedTime,
    articleModifiedTime: () => seo.value.article?.modifiedTime,
    articleAuthor: () => (seo.value.article ? [absolute(profilePath(seo.value.article.author))] : undefined),
  })

  useHead({
    link: () => (seo.value.noindex ? [] : [{ rel: 'canonical', href: url.value }]),
  })
}
